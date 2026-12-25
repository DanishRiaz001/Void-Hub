// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { callOnce, run } from "@/scripts/agent.mjs";
import { agentFile, filePath, portFrom } from "@/scripts/agent-file.mjs";

const secret = "s".repeat(40);
const text = agentFile({ node: "/opt/node/bin/node", folder: "/Users/me/void & hub <2>/app", home: "/Users/me", port: 3000 });

test("the sign-in file starts the helper, restarts it when it stops and holds no secret", () => {
  expect(text).toContain("<string>/Users/me/void &amp; hub &lt;2&gt;/app/scripts/agent.mjs</string>");
  expect(text).toMatch(/<key>RunAtLoad<\/key>\s*<true\/>/);
  expect(text).toMatch(/<key>KeepAlive<\/key>\s*<true\/>/);
  expect(text).not.toMatch(/SECRET|Bearer/);
  expect(filePath("/Users/me")).toBe("/Users/me/Library/LaunchAgents/com.void-hub.agent.plist");
});

test.runIf(process.platform === "darwin")("macOS accepts the sign-in file", () => {
  const folder = mkdtempSync(join(tmpdir(), "void-hub-agent-"));
  try {
    const copy = join(folder, "agent.plist");
    writeFileSync(copy, text);
    expect(execFileSync("plutil", ["-lint", copy], { encoding: "utf8" })).toContain("OK");
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("the port is 3000 unless a number is given", () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(portFrom(["node", "x"])).toBe(3000);
  expect(portFrom(["node", "x", "--port", "3100"])).toBe(3100);
  expect(portFrom(["node", "x", "--port", "evil.example"])).toBeNull();
  quiet.mockRestore();
});

test("one call goes to this computer only, with the secret, and follows no redirect", async () => {
  const send = vi.fn(async () => new Response("{}", { status: 202 }));
  expect(await callOnce({ port: 3000, secret, send })).toBe("working");
  expect(send).toHaveBeenCalledWith(
    "http://localhost:3000/api/worker",
    expect.objectContaining({ method: "POST", redirect: "manual", headers: { authorization: `Bearer ${secret}` } }),
  );
});

test("an app that is away, refuses or has trouble never stops the helper", async () => {
  const answers: (() => Promise<Response>)[] = [
    async () => { throw new TypeError("fetch failed"); },
    async () => new Response(null, { status: 401 }),
    async () => new Response(null, { status: 500 }),
    async () => new Response(null, { status: 307 }),
  ];
  const states = [];
  for (const send of answers) states.push(await callOnce({ port: 3000, secret, send }));
  expect(states).toEqual(["away", "refused", "trouble", "trouble"]);
});

test("the helper waits a minute between calls and speaks only when something changes", async () => {
  const states = ["away", "away", "working", "working", "away"];
  const [said, wait]: [string[], () => Promise<void>] = [[], vi.fn(async () => {})];
  await run({ call: async () => states.shift()!, wait, say: (line: string) => said.push(line), isStopped: () => states.length === 0 });
  expect(wait).toHaveBeenCalledTimes(5);
  expect(said).toHaveLength(3);
  expect(said.join()).not.toContain(secret);
});
