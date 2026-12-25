export type Family = "clothing" | "medical" | "motorbike";

/** Plain names for goods, so the owner reads "hoodies and joggers" and not a page title. */
const goods: [name: string, family: Family, words: RegExp][] = [
  ["hoodies", "clothing", /\bhood(ie|y)s?\b|\bhoodies\b/gi],
  ["sweatshirts", "clothing", /\bsweatshirts?\b|\bcrew ?necks?\b|\bquarter zips?\b/gi],
  ["tracksuits", "clothing", /\btrack ?suits?\b|\b(velour|lounge|matching|jogger) sets?\b/gi],
  ["joggers", "clothing", /\bjoggers?\b|\bsweat ?pants?\b|\btrack ?pants?\b/gi],
  ["T-shirts", "clothing", /\bt-?shirts?\b|\btees\b|\bgraphic tees?\b/gi],
  ["shirts", "clothing", /(?<!-)\bshirts?\b|\bflannels?\b|\bpolos?\b/gi],
  ["jackets", "clothing", /\bjackets?\b|(?<!lab )\bcoats?\b|\bfleeces?\b/gi],
  ["trousers", "clothing", /\btrousers\b|\b(work|cargo|flare) pants?\b/gi],
  ["dresses", "clothing", /\bdresses\b/gi],
  ["denim", "clothing", /\bdenim\b|\bjeans\b/gi],
  ["socks", "clothing", /\bsocks?\b/gi],
  ["hats", "clothing", /\bcaps\b|\bhats?\b|\bbeanies?\b/gi],
  ["bags", "clothing", /\bbags?\b|\btotes?\b/gi],
  ["sportswear", "clothing", /\bsportswear\b|\bactivewear\b|\btraining wear\b|\bathletic wear\b|\bgym wear\b/gi],
  ["team kit", "clothing", /\bteam ?wear\b|\b(football|match|team|club|rugby|training) kits?\b|\bkits\b/gi],
  ["uniforms", "clothing", /\buniforms?\b/gi],
  ["workwear", "clothing", /\bwork ?wear\b|\bhi-?vis\b|\bsafety boots\b/gi],
  ["scrubs", "clothing", /\bscrubs\b/gi],
  ["lab coats", "clothing", /\blab coats?\b/gi],
  ["streetwear", "clothing", /\bstreetwear\b/gi],
  ["underwear", "clothing", /\bunderwear\b|\bthermals\b/gi],
  ["gloves", "clothing", /\bgloves?\b|\bgauntlets?\b/gi],
  ["merchandise", "clothing", /\bmerch(andise)?\b/gi],
  ["clothing", "clothing", /\bclothing\b|\bclothes\b|\bapparel\b|\bgarments?\b/gi],
  ["leather goods", "clothing", /\bleather\b/gi],
  ["riding gear", "motorbike", /\briding gear\b|\bmotor(cycle|bike) (gear|clothing|jackets?|suits?|gloves?)\b|\brace suits?\b|\bhelmets?\b/gi],
  ["medical tools", "medical", /\bsurgical\b|\binstruments?\b|\bforceps\b|\bscissors\b|\bneedle holders?\b|\bscalpels?\b|\bwound care\b/gi],
];

const families: [Family, RegExp][] = [
  ["medical", /\b(surgical|surgery|scissors?|forceps|scalpels?|needle holders?|retractors?|clamps?|dental|instruments?|medical (?!scrubs?|uniforms?|clothing|wear|coats?)\w+)\b/i],
  ["motorbike", /\b(motorbike|motorcycle|moto|racing|race|riding)\b/i],
];

// Words in a product name that say nothing about what it is.
const filler = new Set(["custom", "blank", "heavy", "heavyweight", "lightweight", "premium", "plain", "basic", "quality", "men", "mens", "women", "womens", "kids", "unisex", "new", "best", "and", "for", "with", "the"]);

export const singular = (word: string) => {
  const one = word.endsWith("ies") ? `${word.slice(0, -3)}y` : word.replace(/(ss|ch|sh|x)es$|([^s])s$/, "$1$2");
  return one.length > 2 ? one : word;
};

/** The words of a text, small and in the singular: "Hoodies" becomes "hoody", like "hoody". */
export const wordsOf = (text: string): Set<string> =>
  new Set((text.toLowerCase().replace(/hoodie/g, "hoody").match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu) ?? []).filter((word) => word.length > 2).map(singular));

export const familyOf = (text: string): Family => families.find(([, words]) => words.test(text))?.[0] ?? "clothing";

const general = new Set(["clothing", "merchandise"]);

/** The kinds of goods on a website, the most often named first, and plain "clothing" last. */
export function goodsOn(text: string): { name: string; family: Family }[] {
  return goods
    .map(([name, family, words]) => ({ name, family, count: text.match(words)?.length ?? 0, first: text.search(words) }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => Number(general.has(a.name)) - Number(general.has(b.name)) || b.count - a.count || a.first - b.first)
    .map(({ name, family }) => ({ name, family }));
}

/** The words of a product that matter: "heavyweight hoodie" is about a hoody. */
export const productWords = (product: string) => [...wordsOf(product)].filter((word) => !filler.has(word));

/** True when the text names the product, or sells goods of the same family. */
export function soldLike(product: string, text: string): boolean {
  const words = wordsOf(text);
  if (productWords(product).some((word) => words.has(word))) return true;
  const family = familyOf(product);
  return goodsOn(text).some((one) => one.family === family);
}

const joined = (names: string[]) => names.join(" and ");
const fits = (sentence: string) => sentence.split(/\s+/).length <= 12;

/** At most 12 plain words: the template with two kinds of goods, or one, or just "goods". */
export function inWords(template: (goods: string) => string, text: string, skip: string[] = []): string {
  const names = goodsOn(text).map(({ name }) => name).filter((name) => !skip.includes(name));
  const tries = [joined(names.slice(0, 2)), names[0], "goods"].filter((one): one is string => Boolean(one));
  return tries.map(template).find(fits) ?? template("goods");
}
