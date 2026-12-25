// Lets the real AI judge 24 made-up websites and compares its answers with the right ones.
// All of them: node --env-file=.env.local scripts/check-judge.mjs
// It takes a few minutes. Add 1/2 and later 2/2 at the end to do it in two halves (or 1/4, 2/4 and so on).
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const settings = ["ANTHROPIC_API_KEY", "AI_MODEL_SMALL", "AI_MODEL_WRITING"];
const missing = settings.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.log(`Not run: ${missing.join(" and ")} not set. Nothing was checked against a real AI.`);
  console.log("To run it (with a Claude key this costs a little money): node --env-file=.env.local scripts/check-judge.mjs");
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
const { judgeBusiness } = await import("../lib/ai/judge-business.ts");
const { findClues } = await import("../lib/find-buyers/business-clues.ts");
const { finalScore } = await import("../lib/find-buyers/final-score.ts");
const { labelledBusinesses, pagesOf } = await import("../tests/unit/ai/fixtures/labelled-businesses.ts");

const [part, parts] = (process.argv[2] ?? "1/1").split("/").map(Number);
const chosen = labelledBusinesses.filter((_, index) => index % parts === part - 1);
if (chosen.length === 0) {
  console.log("Write the part like this: 1/2");
  process.exit(2);
}
const real = getAiProvider();
const started = Date.now();
const table = [];
const calledBuyer = [];
let right = 0;
let aiAlone = 0;

for (const business of chosen) {
  const pages = pagesOf(business);
  let raw;
  const watched = { complete: async (request) => (raw = await real.complete(request)) };
  const from = Date.now();
  try {
    const judged = await judgeBusiness({ pages, companyDomain: business.domain, product: business.product }, watched);
    const buyer = judged.could_buy !== "no";
    const good = buyer === business.buyer;
    if (good) right++;
    if ((raw.could_buy !== "no") === business.buyer) aiAlone++;
    if (buyer && !business.buyer) calledBuyer.push(business.id);
    table.push({
      website: business.id,
      answer: `${good ? "right" : "WRONG"}${business.kinds.includes(judged.kind) ? "" : " (other kind)"}`,
      kind: judged.kind,
      could_buy: judged.could_buy,
      score: finalScore(judged, null),
      "AI alone": `${raw.kind}, ${raw.could_buy}`,
      "rule in code": findClues(pages, business.domain, business.product).kind ?? "",
      seconds: ((Date.now() - from) / 1000).toFixed(1),
    });
    console.log(`${good ? "right" : "WRONG"}  ${business.id}: ${judged.could_buy}, "${judged.evidence}" (${judged.signals.join(", ") || "no signals"})`);
  } catch (error) {
    table.push({ website: business.id, answer: "WRONG", kind: `${error.message} ${(error.problems ?? []).join("; ")}` });
  }
}

console.table(table);
console.log(`${right} of ${chosen.length} decisions (buyer or not) are right with ${process.env.AI_MODEL_SMALL.trim()}, in ${Math.round((Date.now() - started) / 1000)} seconds.`);
console.log(`The AI alone, without the rules in code: ${aiAlone} of ${chosen.length}.`);
console.log(`Called a buyer by mistake: ${calledBuyer.join(", ") || "none"}.`);
process.exit(right >= Math.ceil(chosen.length * (21 / 24)) && calledBuyer.length === 0 ? 0 : 1);
