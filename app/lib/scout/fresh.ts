import { places, ruleFor, type CountryRules } from "@/lib/find-buyers/choices";
import { firstName } from "@/lib/find-buyers/first-name";
import { isSkippedSite, toPlainDomain } from "@/lib/search/domain";
import type { SearchResult } from "@/lib/search/provider";
import type { ScoutProduct } from "./gaps";

export type Find = {
  domain: string;
  name: string;
  source_url: string;
  source: "web_search" | "certificate";
  first_seen: string;
  reason: string;
};
export type FreshSearch = { phrase: string; country: string };

const phrasesFor: Record<ScoutProduct["category"], string[]> = {
  clothing: [
    'new streetwear brand launch "now live" {product} {country}',
    '"grand opening" boutique clothing {country}',
    'new activewear brand "just launched" {country}',
    '"now open" independent clothing store {country}',
    'new clothing brand "first collection" {product} {country}',
  ],
  motorbike: ['new motorcycle gear brand launch "now live" {country}', '"grand opening" motorcycle gear shop {country}'],
  uniform: ['new scrubs brand launch "now live" {country}', '"grand opening" uniform store {country}'],
  medical: ['new medical supply store "now open" {country}', '"grand opening" surgical supply store {country}'],
};

const shortNames: Record<string, string> = { US: "USA", GB: "UK" };
const plainWords = (text: string) => text.replace(/[^\p{L}\p{N}&'/ -]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60).toLowerCase();

/** One phrase for each turn. Allowed countries come back after each other country. Blocked countries never come. */
export function nextFreshSearch(turn: number, products: ScoutProduct[], rules: CountryRules): FreshSearch | null {
  const templates = [...new Set(products.flatMap(({ name, category }) => phrasesFor[category].map((text) => text.replace("{product}", () => plainWords(name)))))];
  const allowed = places.filter(({ code }) => ruleFor(rules, code) === "allowed");
  const toCheck = places.filter(({ code }) => ruleFor(rules, code) === "check");
  const countries = toCheck.length ? toCheck.flatMap((place) => [...allowed, place]) : allowed;
  if (templates.length === 0 || countries.length === 0) return null;
  const { code, name } = countries[Math.floor(turn / templates.length) % countries.length];
  return { phrase: templates[turn % templates.length].replace("{country}", () => shortNames[code] ?? name), country: code };
}

// They write about new shops, but they are not the new shop.
const writers = new Set(`apparelnews.net bizjournals.com businesswire.com einpresswire.com eventbrite.com fashionnetwork.com
  fashionunited.com fashionunited.uk forbes.com globenewswire.com highsnobiety.com hypebeast.com kickstarter.com msn.com
  openpr.com patch.com prnewswire.com prweb.com shopify.com vogue.com wwd.com`.split(/\s+/));
const newsName = /news|herald|tribune|gazette|journal|magazine|(^|-)times|times\./;

/** Is this the address of a business that the scout may look at? */
export function mayBeBusiness(domain: string, rules: CountryRules): boolean {
  if (isSkippedSite(domain) || writers.has(domain) || newsName.test(domain)) return false;
  const ending = domain.split(".").at(-1)!.toUpperCase();
  return ending.length !== 2 || ruleFor(rules, ending) !== "blocked";
}

export function businessesIn(results: SearchResult[], rules: CountryRules, now: Date): Find[] {
  const finds = new Map<string, Find>();
  for (const { title, url } of results) {
    const domain = toPlainDomain(url);
    if (!domain || finds.has(domain) || !mayBeBusiness(domain, rules)) continue;
    finds.set(domain, {
      domain,
      name: firstName(title, domain, url),
      source_url: url,
      source: "web_search",
      first_seen: now.toISOString(),
      reason: "Web search saw its page for the first time in the last week.",
    });
  }
  return [...finds.values()];
}
