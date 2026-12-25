import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const settings = ["ANTHROPIC_API_KEY", "AI_MODEL_SMALL", "AI_MODEL_WRITING"];
const missing = settings.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.log(`Not run: ${missing.join(" and ")} not set. Nothing was checked against a real AI.`);
  console.log("To run it (with a Claude key this costs a little money): node --env-file=.env.local scripts/check-emails.mjs");
  process.exit(2);
}

const root = new URL("../", import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    const target = specifier.startsWith("@/")
      ? new URL(specifier.slice(2), root)
      : specifier.startsWith(".") && context.parentURL
        ? new URL(specifier, context.parentURL)
        : null;
    const file = target && new URL(`${target.href}.ts`);
    return file && existsSync(fileURLToPath(file)) ? next(file.href, context) : next(specifier, context);
  },
});

const { getAiProvider } = await import("../lib/ai/provider.ts");
const { scoreDraft } = await import("../lib/drafts/score.ts");
const { sampleEmails } = await import("../tests/unit/ai/fixtures/sample-emails.ts");

const real = getAiProvider();
const only = process.argv.slice(2).find((word) => !word.startsWith("--"));
const samples = sampleEmails.filter(({ id }) => !only || id.includes(only));
let failed = 0;
for (const { id, good, email } of samples) {
  let marks = {};
  const watched = { complete: async (request) => (marks = await real.complete(request)) };
  try {
    const { score, tips } = await scoreDraft(email, watched);
    const right = good === score >= 7;
    if (!right) failed++;
    console.log(`${right ? "pass" : "FAIL"}  ${String(score).padStart(2)}  ${id}`);
    for (const tip of tips) console.log(`          tip: ${tip}`);
    if (!right || process.argv.includes("--marks")) console.log(`          the AI said: ${JSON.stringify(marks)}`);
  } catch (error) {
    failed++;
    console.log(`FAIL   -  ${id}: ${error.message}`);
  }
}
console.log(`${samples.length - failed} of ${samples.length} sample emails landed on the right side of 7 with ${process.env.AI_MODEL_SMALL.trim()}.`);
process.exit(failed ? 1 : 0);
