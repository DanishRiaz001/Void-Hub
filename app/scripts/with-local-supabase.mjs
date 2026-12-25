// Runs a command against the Supabase on this computer, never the online one.
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const status = execFileSync("npx", ["supabase", "status", "--env", "--output-format", "text"], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "ignore"],
});
const local = Object.fromEntries(
  [...status.matchAll(/^([A-Z0-9_]+)=(['"]?)(.*)\2$/gm)].map(([, name, , value]) => [name, value]),
);
if (!local.API_URL || new URL(local.API_URL).hostname !== "127.0.0.1") {
  console.error("Local Supabase is not running. Start it with: npm run db:start");
  process.exit(1);
}

// The 24/7 helper (npm run agent) reads CRON_SECRET from .env.local, so the app must use the same one.
function savedSetting(name) {
  try {
    return readFileSync(new URL("../.env.local", import.meta.url), "utf8").match(new RegExp(`^${name}=(.+)$`, "m"))?.[1]?.trim() || "";
  } catch {
    return "";
  }
}

const [command, ...args] = process.argv.slice(2);
spawn(command, args, {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: local.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: local.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: local.SERVICE_ROLE_KEY,
    LOCAL_DB_URL: local.DB_URL,
    CRON_SECRET: process.env.CRON_SECRET || savedSetting("CRON_SECRET") || randomBytes(32).toString("hex"),
    // Practice services unless asked for real ones with USE_FAKES=false. Tests never ask.
    USE_FAKES: process.env.USE_FAKES === "false" ? "" : "true",
    STOP_LINK_SECRET: process.env.STOP_LINK_SECRET || randomBytes(32).toString("hex"),
    SITE_URL: process.env.SITE_URL || "https://void-hub-test.example",
  },
}).on("exit", (code) => process.exit(code ?? 1));
