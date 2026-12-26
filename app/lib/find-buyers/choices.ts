import { canBeOffered } from "@/lib/ai/product";
import { countryName } from "@/lib/leads/countries";

export const buyerTypes = [
  "Clothing brands", "Online stores", "Retail stores", "Print shops", "Motorcycle shops", "Uniform shops", "Medical suppliers",
] as const;

// Shown only when "Medical suppliers" is chosen above. "Any specialty" means no specialty filter is applied.
export const medicalSpecialties = [
  "Any specialty", "Neurosurgeons", "Spine surgeons", "Plastic surgeons", "Orthopedic surgeons", "Arthroscopic surgeons", "General surgeons", "Dental surgeons",
] as const;

export const businessSizes = [
  { value: "small", label: "Small to medium (recommended)" },
  { value: "any", label: "Any size" },
] as const;

// The scout's automatic daily cycle only ever looks at these six countries, on purpose, to keep its coverage focused.
// The manual "Find buyers" form instead lets the owner pick any country (see lib/leads/countries.ts) and uses placeInText below for that.
export const places = [
  { code: "US", name: "United States", inText: "the United States" },
  { code: "GB", name: "United Kingdom", inText: "the United Kingdom" },
  { code: "CA", name: "Canada", inText: "Canada" },
  { code: "NL", name: "Netherlands", inText: "the Netherlands" },
  { code: "DE", name: "Germany", inText: "Germany" },
  { code: "AT", name: "Austria", inText: "Austria" },
] as const;

// Well-known countries whose English name grammatically needs "the" in front of it.
const needsThe = new Set(["US", "GB", "NL", "PH", "AE", "DO", "BS", "GM", "CZ", "KM", "MH", "SD"]);

// ZZ: the country is not known yet, as for new web addresses that the scout finds.
export const placeInText = (code: string): string => {
  const known = places.find((place) => place.code === code)?.inText;
  if (known) return known;
  if (code === "ZZ") return "any country";
  const name = countryName(code);
  return needsThe.has(code) ? `the ${name}` : name;
};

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
