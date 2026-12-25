import type { ProductRecord } from "@/lib/ai";
import { placeInText, places, ruleFor, type buyerTypes, type CountryRules } from "@/lib/find-buyers/choices";
import { buildSearchPhrases } from "@/lib/search/phrases";

const dayMs = 24 * 60 * 60 * 1000;
const longAgoDays = 30;
const restDays = 7;
const manyGood = 3;

type BuyerType = (typeof buyerTypes)[number];

// The best buyers of each kind of product come first. A search costs part of a small allowance, so pairs that make no sense, like motorcycle shops for a staff uniform, are left out.
const buyersFor: Record<ProductRecord["category"], readonly BuyerType[]> = {
  clothing: ["Clothing brands", "Online stores", "Print shops", "Uniform shops"],
  motorbike: ["Motorcycle shops", "Online stores"],
  uniform: ["Uniform shops", "Medical suppliers", "Online stores"],
  medical: ["Medical suppliers", "Online stores"],
};

export type PastSearch = {
  id: string;
  buyer_type: string;
  country: string;
  product_id: string;
  searched_at: string;
  finished: boolean;
  added: number;
  good: number;
};
export type ScoutProduct = Pick<ProductRecord, "id" | "name" | "category">;
export type Gap = {
  buyerType: BuyerType;
  country: string;
  product: { id: string; name: string };
  searchId: string | null;
  phrases: string[];
  reason: string;
};

type Kind = "never" | "unfinished" | "good" | "old";
const order: Record<Kind, number> = { never: 0, unfinished: 0, good: 1, old: 2 };
const daysSince = (at: string, now: Date) => Math.floor((now.getTime() - Date.parse(at)) / dayMs);

function kindOf(past: PastSearch | undefined, now: Date): Kind | null {
  if (!past) return "never";
  const days = daysSince(past.searched_at, now);
  if (!past.finished) return days >= 1 ? "unfinished" : null;
  if (days >= longAgoDays) return "old";
  // A search that brought nothing new last time would only bring the same companies again.
  return days >= restDays && past.good >= manyGood && past.added > 0 ? "good" : null;
}

type Candidate = Omit<Gap, "reason"> & { kind: Kind; past?: PastSearch };

function reasonFor({ kind, past, buyerType, country, product }: Candidate, tried: number, now: Date): string {
  const who = buyerType.toLowerCase();
  const where = placeInText(country);
  if (kind === "never" && tried === 0) return `Nobody has looked for ${who} in ${where} yet.`;
  if (kind === "never") return `Nobody has looked for ${who} in ${where} who may want ${product.name} yet.`;
  if (kind === "unfinished") return `The search for ${who} in ${where} did not finish, so it is worth another try.`;
  if (kind === "good") return `The search for ${who} in ${where} brought ${past!.good} good matches, so there may be more.`;
  return `The last search for ${who} in ${where} was ${daysSince(past!.searched_at, now)} days ago.`;
}

function phrasesFor(buyerType: string, country: string, product: string): string[] | null {
  try {
    return buildSearchPhrases({ buyerType, country, product });
  } catch {
    return null;
  }
}

/** The next best searches, best first. Allowed countries come first, and blocked countries never. */
export function findGaps(known: { products: ScoutProduct[]; rules: CountryRules; searches: PastSearch[]; now: Date }, most = 5): Gap[] {
  const { products, rules, searches, now } = known;
  const pair = (buyerType: string, country: string) => `${buyerType}|${country}`;
  const latest = new Map<string, PastSearch>();
  const tried = new Map<string, number>();
  const count = (key: string) => tried.set(key, (tried.get(key) ?? 0) + 1);
  for (const search of searches) {
    const key = `${pair(search.buyer_type, search.country)}|${search.product_id}`;
    const other = latest.get(key);
    if (!other || other.searched_at < search.searched_at) latest.set(key, search);
    count(pair(search.buyer_type, search.country));
  }

  const candidates: Candidate[] = [];
  for (const { code } of places.filter((place) => ruleFor(rules, place.code) !== "blocked")) {
    for (const { id, name, category } of products) {
      for (const buyerType of buyersFor[category]) {
        const past = latest.get(`${pair(buyerType, code)}|${id}`);
        const kind = kindOf(past, now);
        const phrases = kind && phrasesFor(buyerType, code, name);
        if (kind && phrases) candidates.push({ buyerType, country: code, product: { id, name }, searchId: past?.id ?? null, phrases, kind, past });
      }
    }
  }

  const triedFor = ({ buyerType, country }: Candidate) => tried.get(pair(buyerType, country)) ?? 0;
  const rank = (gap: Candidate) => [ruleFor(rules, gap.country) === "allowed" ? 0 : 1, order[gap.kind], triedFor(gap)];
  const comesFirst = (a: Candidate, b: Candidate) => {
    const [left, right] = [rank(a), rank(b)];
    const place = left.findIndex((value, index) => value !== right[index]);
    return place >= 0 && left[place] < right[place];
  };

  const gaps: Gap[] = [];
  while (gaps.length < most && candidates.length > 0) {
    const best = candidates.reduce((first, next) => (comesFirst(next, first) ? next : first));
    candidates.splice(candidates.indexOf(best), 1);
    const { buyerType, country, product, searchId, phrases } = best;
    gaps.push({ buyerType, country, product, searchId, phrases, reason: reasonFor(best, triedFor(best), now) });
    count(pair(buyerType, country));
  }
  return gaps;
}
