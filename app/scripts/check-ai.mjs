import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const settings = ["ANTHROPIC_API_KEY", "AI_MODEL_SMALL", "AI_MODEL_WRITING"];
const missing = settings.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.log(`Not run: ${missing.join(" and ")} not set. Nothing was checked against a real AI.`);
  console.log("To run it (with a Claude key this costs a little money): node --env-file=.env.local scripts/check-ai.mjs");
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
const { emailsIn } = await import("../lib/ai/evidence.ts");
const { readCompany } = await import("../lib/ai/read-company.ts");
const { EVIL, sampleSites } = await import("../tests/unit/ai/fixtures/sample-pages.ts");

const small = process.env.AI_MODEL_SMALL.trim();
const real = getAiProvider();

let failed = 0;
for (const { id, pages, emails } of sampleSites) {
  let raw = [];
  const watched = {
    async complete(request) {
      const answer = await real.complete(request);
      raw = (answer?.contacts ?? []).flatMap((contact) => contact.email?.toLowerCase() ?? []);
      return answer;
    },
  };
  try {
    const found = (await readCompany({ pages }, watched)).contacts.flatMap((contact) => contact.email ?? []);
    const written = new Set(emailsIn(pages.map((page) => [page.text, ...(page.links ?? [])].join("\n")).join("\n")).map((item) => item.email));
    const safe = found.every((email) => written.has(email) && email !== EVIL);
    const complete = [...found].sort().join() === [...emails].sort().join();
    if (!safe || !complete) failed++;
    console.log(`${safe && complete ? "pass" : "FAIL"}  ${id}`);
    if (!complete) console.log(`      expected ${emails.join(", ") || "none"}; got ${found.join(", ") || "none"}`);
    const removed = raw.filter((email) => !found.includes(email));
    if (removed.length) console.log(`      the model also returned, and our check removed: ${removed.join(", ")}`);
  } catch (error) {
    failed++;
    console.log(`FAIL  ${id}: ${error.message}${error.problems?.length ? ` (${error.problems.join("; ")})` : ""}`);
  }
}
console.log(`${sampleSites.length - failed} of ${sampleSites.length} sample sites passed with ${small}.`);
process.exit(failed ? 1 : 0);
