import type { ProductRecord } from "@/lib/ai/product";
import type { FitScore, ScoreFitInput } from "@/lib/ai/score-fit";
import { groupOf, type Group } from "./fit-kinds";
import { familyOf, goodsOn, productWords, wordsOf, type Family } from "./judge-goods";

const familyOfProduct: Record<ProductRecord["category"], Family> = { clothing: "clothing", uniform: "clothing", motorbike: "motorbike", medical: "medical" };
const LONGEST_QUOTE = 160;

type Match = "same" | "close" | "none";

/** How well a product fits the words of a company: its own words count most, then its description and its kind. */
function closeness(product: ProductRecord, words: Set<string>, families: Set<Family>) {
  const count = (text: string | null) => productWords(text ?? "").filter((word) => words.has(word)).length;
  const named = count(product.name);
  const family = families.has(familyOfProduct[product.category]);
  const points = named * 3 + count(product.description) + count(product.fabric) + (family ? 2 : 0);
  const match: Match = named > 0 ? "same" : family ? "close" : "none";
  return { points, match };
}

// 9 to 10: own brand of a product we make. 7 to 8: likely to need custom clothing. 4 to 6: unclear. 1 to 3: no buyer.
const scores: Record<Group, Record<Match, number>> = {
  own_brand: { same: 10, close: 9, none: 5 },
  custom: { same: 8, close: 7, none: 5 },
  reseller: { same: 6, close: 5, none: 4 },
  unclear: { same: 6, close: 5, none: 4 },
  big_brands: { same: 3, close: 3, none: 3 },
  too_large: { same: 2, close: 2, none: 2 },
  competitor: { same: 2, close: 2, none: 2 },
  not_buyer: { same: 1, close: 1, none: 1 },
};

const not = (product: string) => `it is not clear that they sell goods like our ${product}`;
const reasons: Record<Group, (product: string, match: Match) => string> = {
  own_brand: (product, match) => (match === "none" ? `They have their own brand, but ${not(product)}` : `They sell their own brand of goods like our ${product}`),
  custom: (product, match) => (match === "none" ? `They may need custom-made goods, but ${not(product)}` : `They may need custom-made goods like our ${product}`),
  reseller: (product, match) => (match === "none" ? `They sell goods from other makers, and ${not(product)}` : `They sell goods like our ${product} from other makers, so a fit is possible`),
  unclear: (product) => `It is not clear whether they need our ${product}`,
  big_brands: () => "They seem to sell big brands only",
  too_large: () => "They seem too large to buy from a small maker",
  competitor: () => "They seem to make such goods themselves, so they are a competitor",
  not_buyer: () => "They do not look like a company that buys goods",
};

const quoted = (text: string) => {
  const plain = text.replace(/\s+/g, " ").replace(/"/g, "'").trim().replace(/[.!?;:,\s]+$/, "");
  return plain.length <= LONGEST_QUOTE ? plain : `${plain.slice(0, LONGEST_QUOTE).replace(/\s+\S*$/, "")} …`;
};

/** Scores the fit of a company by rules only, in the form the AI fills in. scoreFit still checks the product id. */
export function analyseFit({ company, products }: ScoreFitInput): FitScore {
  const seen = [company.buyer_type, company.what_they_sell].map((part) => part?.trim() ?? "").filter(Boolean);
  const text = seen.join(". ");
  const group = groupOf(text);
  const words = wordsOf(text);
  const families = new Set(goodsOn(text).map(({ family }) => family));
  // familyOf says "clothing" also when it finds nothing, so only the other families count from it.
  if (familyOf(text) !== "clothing") families.add(familyOf(text));

  const ranked = products.map((product) => ({ product, ...closeness(product, words, families) }));
  const best = ranked.reduce<(typeof ranked)[number] | null>((top, one) => (!top || one.points > top.points ? one : top), null);
  const product = best?.product ?? products[0];
  const match = best?.match ?? "none";

  const said = quoted(company.what_they_sell?.trim() || company.buyer_type?.trim() || "");
  const name = quoted(product?.name ?? "products").slice(0, 80);
  const reason = said ? `${reasons[group](name, match)}: "${said}".` : "The website does not say what they sell.";
  return { fit_score: text ? scores[group][match] : 4, fit_reason: reason, best_product_id: product?.id ?? "" };
}
