import { toPlainDomain } from "@/lib/search/domain";
import { ruleFor, type CountryRules } from "./choices";

// Country endings that anybody can buy for a brand name say nothing about the place.
const freeEndings = new Set("ac ai am bz cc cd co cx dj fm gg gl gs im io la li ly me ms mu nu pw sc sh so st tc tk to tv vc vg ws".split(" "));

const phonePrefixes: Record<string, string[]> = {
  "1": ["US", "CA"], "31": ["NL"], "32": ["BE"], "33": ["FR"], "34": ["ES"], "351": ["PT"], "353": ["IE"], "358": ["FI"],
  "39": ["IT"], "41": ["CH"], "420": ["CZ"], "43": ["AT"], "44": ["GB"], "45": ["DK"], "46": ["SE"], "47": ["NO"],
  "48": ["PL"], "49": ["DE"], "61": ["AU"], "64": ["NZ"], "81": ["JP"], "86": ["CN"], "91": ["IN"], "92": ["PK"],
};
const somewhereElse = ["?"];

function endingCountry(domain: string): string[] | null {
  const ending = (toPlainDomain(domain) ?? domain).split(".").at(-1)!.toLowerCase();
  if (ending === "uk") return ["GB"];
  if (ending === "eu") return somewhereElse;
  return /^[a-z]{2}$/.test(ending) && !freeEndings.has(ending) ? [ending.toUpperCase()] : null;
}

function phoneCountry(phone: string): string[] | null {
  const digits = phone.replace(/^tel:/i, "").replace(/\(0\)/g, "").replace(/[^\d+]/g, "").replace(/^00/, "+");
  if (!digits.startsWith("+")) return null;
  for (const length of [3, 2, 1]) {
    const prefix = digits.slice(1, 1 + length);
    if (Object.hasOwn(phonePrefixes, prefix)) return phonePrefixes[prefix];
  }
  return somewhereElse;
}

export type CountryClues = {
  aiCountry: string | null;
  searchedCountry: string | null;
  domain: string;
  phones: string[];
  rules: CountryRules;
};

/**
 * The AI alone never makes a country "allowed". Any clue for a blocked country wins.
 * When the clues do not agree, the country stays empty, and then email waits for the owner.
 */
export function settleCountry({ aiCountry, searchedCountry, domain, phones, rules }: CountryClues): string | null {
  const clues = [endingCountry(domain), ...phones.map(phoneCountry)].filter((clue) => clue !== null);
  const blocked = [aiCountry, ...clues.flat()].find((country) => country && ruleFor(rules, country) === "blocked");
  if (blocked) return blocked;
  if (!aiCountry) return null;
  if (clues.some((clue) => !clue.includes(aiCountry))) return null;
  if (aiCountry !== searchedCountry && ruleFor(rules, aiCountry) === "allowed") return null;
  return aiCountry;
}
