import { missingSettings } from "@/lib/settings";

export function register() {
  const missing = missingSettings();
  if (missing.length === 0) return;
  console.error(`VOID HUB cannot start. Missing settings: ${missing.join(", ")}. See .env.example.`);
  if (process.env.NEXT_RUNTIME === "nodejs") process.exit(1);
  throw new Error("Missing settings");
}
