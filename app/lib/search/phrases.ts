export type SearchChoices = { buyerType: string; country: string; product: string; size?: "small" | "any"; specialty?: string };

// Every phrase asks for words that stand on the pages of a business, such as "our story" or "stockists".
// A phrase with only the product name would find product pages.
const phrasesByBuyer: Record<string, string[]> = {
  "clothing brand": [
    'independent clothing brand {product} "our story" {country}',
    '{product} brand "wholesale inquiries" {country}',
    '{product} own label brand "stockists" {country}',
    'small streetwear brand {product} "about us" {country}',
  ],
  "online store": [
    'online boutique {product} "about us" {country}',
    'independent clothing store {product} own label "contact us" {country}',
    '{product} boutique "private label" {country}',
    'online clothing shop {product} "become a stockist" {country}',
  ],
  "retail store": [
    'independent retail store {product} "visit our store" {country}',
    'boutique shop {product} "about us" {country}',
    'independent retailer {product} "our story" {country}',
    'small boutique {product} "contact us" {country}',
  ],
  "print shop": [
    'screen printing shop custom {product} "get a quote" {country}',
    'embroidery and print company {product} "about us" {country}',
    'company merchandise and promotional clothing {product} "contact us" {country}',
    'custom team wear and print shop {product} bulk order {country}',
  ],
  "motorcycle shop": [
    'motorcycle gear store {product} "about us" {country}',
    'motorcycle apparel brand {product} "dealer inquiries" {country}',
    'motorcycle clothing distributor {product} "become a dealer" {country}',
    'independent motorcycle shop {product} own brand "contact us" {country}',
  ],
  "uniform shop": [
    'uniform shop {product} "about us" {country}',
    'workwear and uniform supplier {product} "trade account" {country}',
    'school and team wear supplier {product} "contact us" {country}',
    'uniform company {product} distributor "wholesale" {country}',
  ],
  "medical supplier": [
    'medical supply company {product} "about us" {country}',
    '{product} distributor "request a catalog" {country}',
    'surgical and medical supplier {product} "become a dealer" {country}',
    'independent medical supplier {product} own brand "contact us" {country}',
  ],
};

// Used instead of phrasesByBuyer["medical supplier"] when a real specialty (not "Any specialty") is chosen,
// to target the surgeons who would buy that instrument line rather than medical suppliers in general.
const medicalSpecialtyPhrases = (specialty: string): string[] => [
  `${specialty} instrument supplier {product} "about us" {country}`,
  `${specialty} instrument distributor {product} "request a catalog" {country}`,
  `surgical instrument supplier for ${specialty} {product} "become a dealer" {country}`,
  `independent ${specialty} instrument supplier {product} own brand "contact us" {country}`,
];

const anyBuyer = [
  '{buyer} {product} "about us" {country}',
  '{buyer} {product} "wholesale inquiries" {country}',
  '{buyer} {product} "stockists" {country}',
  'independent {buyer} {product} "contact us" {country}',
];

const shortCountryNames: Record<string, string> = { US: "USA", GB: "UK" };

export function countryCode(country: string): string {
  const code = country.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) throw new Error("Choose a country.");
  return code;
}

function countryName(code: string): string {
  const name = shortCountryNames[code] ?? new Intl.DisplayNames(["en"], { type: "region" }).of(code);
  if (!name || name === code) throw new Error("Choose a country.");
  return name;
}

const longest = 60;

function clean(value: string, question: string): string {
  const text = value
    .replace(/[^\p{L}\p{N}&'/ -]+/gu, " ")
    .replace(/(^|\s)-+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, longest)
    .trim()
    .toLowerCase();
  if (!text) throw new Error(question);
  return text;
}

/** A product name that the owner typed, without signs that a search service reads as commands. */
export const cleanProduct = (typed: string) => clean(typed, "Type a product name with letters, such as velour tracksuit.");

/** A medical specialty, cleaned the same way as a product name. */
export const cleanSpecialty = (typed: string) => clean(typed, "Choose a medical specialty.");

const noSpecialtyChosen = (specialty: string | undefined) => !specialty || specialty.trim().toLowerCase() === "any specialty";

export function buildSearchPhrases(choices: SearchChoices): string[] {
  const buyer = clean(choices.buyerType, "Choose who buys from you.");
  const product = clean(choices.product, "Choose what you will offer.");
  const country = countryName(countryCode(choices.country));
  const kind = buyer.replace(/s$/, "");
  const specialty = kind === "medical supplier" && !noSpecialtyChosen(choices.specialty) ? cleanSpecialty(choices.specialty!) : "";
  const templates = specialty
    ? medicalSpecialtyPhrases(specialty)
    : Object.hasOwn(phrasesByBuyer, kind)
      ? phrasesByBuyer[kind]
      : anyBuyer;
  // Biases results toward small, independent shops instead of big manufacturers. A plain extra term, never a "-word" exclusion the search service may not support.
  const sized = choices.size === "small" ? templates.map((template) => template.replace(/\{country\}$/, "small business {country}")) : templates;
  return sized.map((template) =>
    template
      .replace("{buyer}", () => buyer)
      .replace("{product}", () => product)
      .replace("{country}", () => country),
  );
}
