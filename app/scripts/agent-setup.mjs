// npm run agent:install starts the helper at every sign-in and again when it stops. npm run agent:remove takes it away.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { agentFile, filePath, label, portFrom } from "./agent-file.mjs";

const job = process.argv[2];
if (process.platform !== "darwin" || !["install", "remove"].includes(job)) {
  console.error("Use this on a Mac with: npm run agent:install or npm run agent:remove");
  process.exit(1);
}
const home = homedir();
const file = filePath(home);
const area = `gui/${process.getuid()}`;

function stopOld() {
  try {
    execFileSync("launchctl", ["bootout", `${area}/${label}`], { stdio: "ignore" });
  } catch {
    // It was not running.
  }
}

if (job === "remove") {
  stopOld();
  rmSync(file, { force: true });
  console.log("The helper is removed. It does not start by itself any more.");
} else {
  const port = portFrom(process.argv);
  if (!port) process.exit(1);
  const folder = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
  mkdirSync(dirname(file), { recursive: true });
  stopOld();
  writeFileSync(file, agentFile({ node: process.execPath, folder, home, port }), { mode: 0o644 });
  try {
    execFileSync("launchctl", ["bootstrap", area, file], { stdio: "ignore" });
    console.log("The helper runs now and starts at every sign-in. The app itself must be running too.");
  } catch {
    console.log("The helper is saved and starts at your next sign-in. The app itself must be running too.");
  }
  console.log("If macOS asks to let node open your Downloads folder, choose Allow. The log is ~/Library/Logs/void-hub-agent.log");
}
