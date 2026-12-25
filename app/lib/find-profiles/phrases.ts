import { networks, type Network } from "./networks";

export const maxProfileSearches = 3;
export const maxWebsiteSearches = 6;

const siteOf: Record<Network, string> = { instagram: "instagram.com", facebook: "facebook.com", linkedin: "linkedin.com/company" };

const wordsForBuyer: Record<string, string> = {
  "clothing brands": '"streetwear brand"',
  "online stores": '"online clothing store"',
  "print shops": '"screen printing"',
  "motorcycle shops": '"motorcycle gear"',
  "uniform shops": '"uniform store"',
};

const shortCountryNames: Record<string, string> = { US: "USA", GB: "UK" };

function countryName(country: string): string {
  const code = country.trim().toUpperCase();
  return shortCountryNames[code] ?? new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
}

// Signs that the search service would read as a command are removed.
const plainWords = (text: string) =>
  text
    .replace(/[^\p{L}\p{N}&'/ -]+/gu, " ")
    .replace(/(^|\s)-+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .trim();

/** The one place that chooses the product words. A typed product comes before the saved one. */
export function productWords(search: { product: { name: string } | null; productText?: string | null }): string {
  return plainWords(search.productText?.trim() || search.product?.name || "").toLowerCase();
}

export function profilePhrases(search: { buyerType: string; country: string; product: string }): { network: Network; phrase: string }[] {
  const buyer = search.buyerType.trim().toLowerCase();
  const who = Object.hasOwn(wordsForBuyer, buyer) ? wordsForBuyer[buyer] : `"${plainWords(buyer).replace(/s$/, "")}"`;
  return networks.slice(0, maxProfileSearches).map((network) => ({
    network,
    phrase: [`site:${siteOf[network]}`, who, search.product, countryName(search.country)].filter(Boolean).join(" "),
  }));
}

export const websitePhrase = (name: string, country: string) => `"${plainWords(name)}" official website ${countryName(country)}`;
