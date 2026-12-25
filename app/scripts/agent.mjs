// Keeps the app working day and night: once a minute it asks the app on this computer to plan and do its work.
// Start it with: npm run agent
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { portFrom } from "./agent-file.mjs";

export const everyMs = 60_000;

const words = {
  working: "The app answers. Work is planned every minute.",
  away: "The app is not running. Waiting for it, and trying again every minute.",
  refused: "The app refused the call. CRON_SECRET must be the same here and in the app. Start both again.",
  trouble: "The app answered with a problem. Trying again every minute.",
};

/** One call to the worker. The secret goes only to this computer, and a redirect is never followed. */
export async function callOnce({ port, secret, send = fetch, timeoutMs = 45_000 }) {
  try {
    const answer = await send(`http://localhost:${port}/api/worker`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    await answer.body?.cancel();
    if (answer.status === 202) return "working";
    return answer.status === 401 ? "refused" : "trouble";
  } catch {
    return "away";
  }
}

/** Says something only when the state changes, so the log stays small. */
export async function run({ call, wait, say, isStopped = () => false }) {
  let before = null;
  while (!isStopped()) {
    const state = await call();
    if (state !== before) say(words[state]);
    before = state;
    await wait();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = portFrom(process.argv);
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  if (secret.length < 32) console.error("CRON_SECRET is missing or too short. Add it to .env.local, then start the helper again.");
  if (!port || secret.length < 32) process.exit(1);
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));
  await run({
    call: () => callOnce({ port, secret }),
    wait: () => sleep(everyMs),
    say: (text) => console.log(`${new Date().toISOString()} ${text}`),
  });
}
