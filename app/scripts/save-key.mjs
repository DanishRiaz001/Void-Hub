// Saves the copied text into .env.local without showing it, then clears the clipboard. Mac only.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../.env.local", import.meta.url);
const example = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
const name = process.argv[2] ?? "";
const starts = {
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_",
  ANTHROPIC_API_KEY: "sk-ant-",
};

const stop = (message) => {
  console.error(`Not saved. ${message}`);
  process.exit(1);
};
if (!/^[A-Z_]+$/.test(name) || !example.includes(`\n${name}=`)) stop("Unknown setting name.");
const value = execFileSync("pbpaste", { encoding: "utf8" }).trim();
if (!/^[\x21-\x7e]{8,}$/.test(value) || /["'`$\\#]/.test(value)) stop("The copied text does not look like a key. Copy it again.");
if (starts[name] && !value.startsWith(starts[name])) stop(`This key should start with ${starts[name]}. Copy the right one.`);

const text = readFileSync(file, "utf8");
const line = new RegExp(`^${name}=.*$`, "m");
if (!line.test(text)) stop(`${name} is missing from .env.local.`);
writeFileSync(file, text.replace(line, () => `${name}=${value}`), { mode: 0o600 });
execFileSync("pbcopy", { input: "" });
console.log(`Saved ${name}. The clipboard is now empty.`);
