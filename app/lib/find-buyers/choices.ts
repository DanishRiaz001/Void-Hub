import { canBeOffered } from "@/lib/ai/product";

export const buyerTypes = [
  "Clothing brands", "Online stores", "Retail stores", "Print shops", "Motorcycle shops", "Uniform shops", "Medical suppliers",
] as const;

export const businessSizes = [
  { value: "small", label: "Small to medium (recommended)" },
  { value: "any", label: "Any size" },
] as const;

export const places = [
  { code: "US", name: "United States", inText: "the United States" },
  { code: "GB", name: "United Kingdom", inText: "the United Kingdom" },
  { code: "CA", name: "Canada", inText: "Canada" },
  { code: "NL", name: "Netherlands", inText: "the Netherlands" },
  { code: "DE", name: "Germany", inText: "Germany" },
  { code: "AT", name: "Austria", inText: "Austria" },
] as const;

// ZZ: the country is not known yet, as for new web addresses that the scout finds.
export const placeInText = (code: string) => places.find((place) => place.code === code)?.inText ?? (code === "ZZ" ? "any country" : code);

export const goodScore = 7;
/** Database filter: everything except the companies that were judged as "not a buyer". */
export const notRefused = "could_buy.is.null,could_buy.neq.no";

export type CountryRule = "allowed" | "check" | "blocked";
export type CountryRules = Record<string, CountryRule>;
export const ruleFor = (rules: CountryRules, country: string | null): CountryRule =>
  (country && Object.hasOwn(rules, country) && rules[country]) || "check";

export type OfferProduct = {
  id: string;
  name: string;
  is_active: boolean;
  certificate_needed: boolean;
  certificate_path: string | null;
};
export const mayOffer = (product: OfferProduct) => canBeOffered(product as Parameters<typeof canBeOffered>[0]);
