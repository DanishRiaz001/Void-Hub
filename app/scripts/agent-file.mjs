// The text of the file that starts the helper when the owner signs in to this Mac. It holds no secret.
import { join } from "node:path";

export const label = "com.void-hub.agent";
export const filePath = (home) => join(home, "Library", "LaunchAgents", `${label}.plist`);

export function portFrom(args) {
  const place = args.indexOf("--port");
  if (place < 0) return 3000;
  const port = Number(args[place + 1]);
  if (Number.isInteger(port) && port > 0 && port < 65_536) return port;
  console.error("Write the port as a number, for example: npm run agent -- --port 3000");
  return null;
}

const safe = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const line = (text) => `<string>${safe(text)}</string>`;

export function agentFile({ node, folder, home, port }) {
  const log = join(home, "Library", "Logs", "void-hub-agent.log");
  const command = [node, "--env-file-if-exists=.env.local", join(folder, "scripts", "agent.mjs"), "--port", String(port)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  ${line(label)}
  <key>ProgramArguments</key>
  <array>
    ${command.map(line).join("\n    ")}
  </array>
  <key>WorkingDirectory</key>
  ${line(folder)}
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>60</integer>
  <key>StandardOutPath</key>
  ${line(log)}
  <key>StandardErrorPath</key>
  ${line(log)}
</dict>
</plist>
`;
}
