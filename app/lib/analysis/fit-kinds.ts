/** What a company is, read from the few words we keep about it: its type and what it sells. */
export type Group = "competitor" | "not_buyer" | "too_large" | "big_brands" | "own_brand" | "custom" | "reseller" | "unclear";

// A brand that says who sews for it is not a factory.
const madeForThem = /\b(made|sewn|produced|manufactured) (for (us|them) )?(by|with|in|at)\b|\bpartner (factory|factories)\b|\b(manufacturing|production) partners?\b|\bmanufactur\w* (globally|overseas|abroad|ethically)\b/i;
const goodsWords = /\b(cloth\w*|apparel|wear|hoodies?|shirts?|tees|jackets?|uniforms?|kits?|scrubs|socks|caps|hats|bags|instruments?|gloves|gear|merch\w*|goods|products)\b/i;

// The first group that fits wins. The names of kinds in business-kinds.ts are understood too.
const groups: [Group, RegExp][] = [
  ["competitor", /\b(factory|factories|manufacturers?|manufacturing|exporters?|OEM|ODM|sewing workshop|garment makers?|cut and sew)\b/i],
  ["not_buyer", /\b(marketplace|many (different )?sellers|directory|magazine|blog|news site|article|list of (companies|brands|shops)|list or article|not a business|charity|service company|sells a service|does not sell)\b/i],
  ["too_large", /\b(big chain|chain of|chain with|department stores?|hundreds of stores|many stores|retail group|large company|stock exchange)\b/i],
  ["big_brands", /\b(big|famous|well-known|designer|leading|top) (brand )?(brands|names)\b|\boutlet\b|\bresell\w*\b|\bbrands (like|such as)\b/i],
  ["own_brand", /\bown (brand|label|name|line|range|designs?)\b|(?<!(other|different|many|big|famous|top|designer|leading) )\b(brand|label)\b(?![s-])|\b(design|designs|designed) (its|their) own\b/i],
  ["custom", /\b(team|club|school|teams|clubs|schools|teamwear|print\w*|embroider\w*|promo\w*|merch\w*|branded|logos?|uniforms?|workwear|work clothing|hi-?vis|scrubs|custom\w*|corporate|events?)\b/i],
  ["reseller", /\b(shop|shops|store|stores|boutique|retailer|wholesal\w*|distribut\w*|dealer|supplier|stockist|clinics|hospitals)\b/i],
];

const serviceOnly = /\b(agency|dry[- ]clean\w*|laundry|alterations|consultan\w+|web design|repairs?)\b/i;

export function groupOf(text: string): Group {
  if (serviceOnly.test(text) && !goodsWords.test(text.replace(new RegExp(serviceOnly.source, "gi"), ""))) return "not_buyer";
  for (const [group, words] of groups) {
    if (group === "competitor" && madeForThem.test(text)) continue;
    if (words.test(text)) return group;
  }
  return "unclear";
}
