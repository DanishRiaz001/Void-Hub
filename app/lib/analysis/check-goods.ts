import type { Mark } from "@/lib/ai/check-message";
import { groupOf } from "./fit-kinds";
import { goodsOn } from "./judge-goods";

/** Kinds of goods. A buyer of one kind may also sell or use goods of a close kind. */
export type Kind = "clothing" | "sport" | "uniform" | "moto" | "medical" | "socks" | "leather" | "print";

const kinds: [Kind, RegExp, string][] = [
  ["clothing", /\b(?:cloth(?:ing|es)|apparel|garments?|fashion|street ?wear|menswear|womenswear|unisex|hood(?:ie|y)s?|hoodies|sweatshirts?|sweaters?|crew ?necks?|pullovers?|t-?shirts?|tees|tops|shirts?|polos?|jackets?|coats?|parkas?|fleeces?|joggers?|sweat ?pants|trousers|pants|jeans|denim|shorts|dresses|skirts|knitwear|loungewear|outerwear|caps|hats?|beanies?|merch(?:andise)?|basics|track ?suits?|zip (?:tops?|ups?))\b/i, "clothing"],
  ["sport", /\b(?:sports? ?wear|activewear|athleisure|gym ?wear|gym|fitness|training (?:wear|tops?|kits?)|athletic\w*|athletes?|running|runners?|singlets?|jerseys?|(?:football|match|team|club|rugby|training|sports?) kits?|team ?wear|teams|clubs?|football|soccer|rugby|cricket|basketball|hockey|cycling|yoga|leggings|track ?suits?|warm-?ups?)\b/i, "sportswear"],
  ["uniform", /\b(?:uniforms?|work ?wear|hi-?vis|high[- ]vis\w*|safety wear|scrubs?|aprons?|tunics?|chef\w*|lab coats?|overalls|coveralls|corporate wear|staff wear|hospitality|nurses?|nursing|healthcare|care homes?|schools?)\b/i, "uniforms"],
  ["moto", /\b(?:motor ?bikes?|motor ?cycl\w*|moto|bikers?|riding gear|race ?suits?|racing|track ?days?|helmets?|leathers)\b/i, "motorbike gear"],
  ["medical", /\b(?:medical|surgical|surgery|surgeons?|dental|dentists?|clinics?|hospitals?|(?<!musical )instruments?|forceps|scissors|scalpels?|needle holders?|veterinar\w*)\b/i, "medical goods"],
  ["socks", /\b(?:socks?|hosiery|tights|stockings|leg ?wear)\b/i, "socks"],
  ["leather", /\bleather\w*\b/i, "leather goods"],
  // "printed tees" and "custom hoodies", but not "art prints", "customers" or "promo codes".
  ["print", /\b(?:screen ?print\w*|print(?:ing|ers?|shop)|embroider\w*|dtg|heat press|promotional (?:products?|goods|items|merch\w*|clothing|wear|gifts?)|branded (?:merch\w*|clothing|apparel|wear|goods|items|gifts?)|custom(?!er)\w*|blanks)\b/i, "printing"],
];

// Goods of another family: a buyer who sells only these has no use for clothing or tools.
const otherGoods =
  /\b(?:candles?|soaps?|ceramics?|pottery|mugs?|furniture|sofas?|lamps?|lighting|coffee|teas?|food|snacks?|chocolates?|bakery|cakes?|wines?|beers?|spirits|drinks?|jewel(?:le)?ry|necklaces?|earrings?|watches|cosmetics|skin ?care|make-?up|perfumes?|fragrances?|toys?|board games|musical instruments|books?|stationery|electronics?|phones?|computers?|laptops?|software|plants?|flowers?|garden\w*|seeds|paints?|posters?|car parts|tyres?|tires?|bicycles?|e-?bikes?|pet food|cookware|kitchenware|homeware|home ?d[eé]cor|rugs?|carpets?|glassware|tiles?|hardware|machinery|chemicals?|supplements?|vitamins?|cbd|vapes?|tobacco|real estate|insurance|loans?)\b/gi;

const kindsIn = (text: string): Kind[] => kinds.filter(([, words]) => words.test(text)).map(([kind]) => kind);

const fromCategory: Record<string, Kind> = { clothing: "clothing", motorbike: "moto", uniform: "uniform", medical: "medical" };

/** How close a buyer's goods are to our product. Missing pairs are goods of another family. */
const closeness: Record<Kind, Partial<Record<Kind, Mark>>> = {
  clothing: { clothing: "yes", sport: "yes", socks: "yes", print: "yes", leather: "partly", uniform: "partly", moto: "partly" },
  sport: { clothing: "yes", sport: "yes", socks: "yes", print: "yes", leather: "partly", uniform: "partly", moto: "partly" },
  socks: { clothing: "yes", sport: "yes", socks: "yes", print: "yes", leather: "partly", uniform: "partly", moto: "partly" },
  leather: { leather: "yes", moto: "yes", clothing: "yes", sport: "partly", socks: "partly", print: "partly", uniform: "partly" },
  uniform: { uniform: "yes", medical: "yes", clothing: "partly", sport: "partly", socks: "partly", print: "partly", leather: "partly", moto: "partly" },
  moto: { moto: "yes", leather: "yes", clothing: "partly", sport: "partly", socks: "partly", print: "partly", uniform: "partly" },
  medical: { medical: "yes", uniform: "partly" },
  print: {},
};
const worth: Record<Mark, number> = { yes: 2, partly: 1, no: 0 };

type Product = { name: string; category: string; description: string };
type Company = { buyer_type: string | null; what_they_sell: string | null };

function productKinds({ name, category }: Product): Kind[] {
  const own = (Object.hasOwn(fromCategory, category) ? fromCategory[category] : kindsIn(category)[0]) ?? "clothing";
  return own === "clothing" ? [...new Set([own, ...kindsIn(name).filter((kind) => kind !== "print")])] : [own];
}

/** The buyer's goods: what they sell is the truth, the kind of buyer helps when it names no goods. */
function buyerKinds({ buyer_type, what_they_sell }: Company): { kinds: Kind[]; others: string[]; known: boolean } {
  const sells = what_they_sell?.trim() ?? "";
  const others = [...new Set((sells.match(otherGoods) ?? []).map((word) => word.toLowerCase()))];
  const found = kindsIn(sells);
  const kinds = found.length || others.length ? found : kindsIn(buyer_type ?? "");
  return { kinds, others, known: Boolean(sells || buyer_type?.trim()) };
}

/** yes when they sell or use goods of the same family as our product, no when their goods are of another family. */
export function wouldUseIt(product: Product, company: Company): Mark {
  const { kinds: theirs, others } = buyerKinds(company);
  if (!theirs.length) return others.length ? "no" : "partly";
  const marks = productKinds(product).flatMap((ours) => theirs.map((kind) => closeness[ours][kind] ?? "no"));
  return marks.reduce((best, mark) => (worth[mark] > worth[best] ? mark : best), "no");
}

const joined = (names: string[]) => names.slice(0, 2).join(" and ");

/** A few plain words for their goods, from our own word lists. */
export function dealsIn(company: Company): string {
  const sells = company.what_they_sell?.trim() ?? "";
  const { kinds: theirs, others, known } = buyerKinds(company);
  const named = theirs.length ? goodsOn(sells).map(({ name }) => name) : [];
  if (named.length) return joined(named);
  if (theirs.length) return joined(theirs.map((kind) => kinds.find(([one]) => one === kind)![2]));
  if (others.length) return joined(others);
  return known ? "goods that the website does not make clear" : "unknown: the website says nothing about their goods";
}

/** What they would do with our product, in a few words. */
export function plannedUse(company: Company, use: Mark): string {
  if (use === "no") return "nothing";
  const text = [company.buyer_type, company.what_they_sell].filter(Boolean).join(". ");
  const theirs = kindsIn(text);
  const group = groupOf(text);
  const plan =
    group === "own_brand" ? "sell it under their own label"
    : theirs.includes("print") ? "print or embroider it for their customers"
    : group === "custom" && theirs.includes("sport") ? "supply it to their teams and clubs"
    : group === "custom" && theirs.includes("uniform") ? "supply it as a uniform"
    : group === "reseller" ? "sell it in their shop"
    : "sell it to their customers";
  return use === "partly" ? `maybe ${plan}` : plan;
}
