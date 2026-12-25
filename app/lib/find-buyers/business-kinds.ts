export const businessKinds = [
  "own_brand", "shop", "team_or_club_supplier", "print_or_promo", "uniform_or_workwear", "distributor", "medical_supplier",
  "manufacturer_competitor", "marketplace", "directory_or_article", "big_chain", "service_only", "not_a_business", "unclear",
] as const;
export type BusinessKind = (typeof businessKinds)[number];

export const couldBuyAnswers = ["yes", "maybe", "no"] as const;
export type CouldBuy = (typeof couldBuyAnswers)[number];

export const buySignals = [
  "own_label", "similar_products", "asks_for_suppliers", "custom_work", "small_company", "newly_launched", "contact_details",
] as const;
export type BuySignal = (typeof buySignals)[number];

export type BusinessJudgement = {
  kind: BusinessKind;
  could_buy: CouldBuy;
  /** A sentence from the website itself, or empty when the website gives none. */
  evidence: string;
  signals: BuySignal[];
};

export const kindNames: Record<BusinessKind, string> = {
  own_brand: "Own brand",
  shop: "Shop",
  team_or_club_supplier: "Team and club supplier",
  print_or_promo: "Print and promotion",
  uniform_or_workwear: "Uniforms and workwear",
  distributor: "Wholesaler",
  medical_supplier: "Medical supplier",
  manufacturer_competitor: "Factory",
  marketplace: "Marketplace",
  directory_or_article: "List or article",
  big_chain: "Big chain",
  service_only: "Service company",
  not_a_business: "Not a business",
  unclear: "Not clear",
};

export const signalNames: Record<BuySignal, string> = {
  own_label: "has its own label",
  similar_products: "sells similar products",
  asks_for_suppliers: "speaks about suppliers or wholesale",
  custom_work: "does custom work",
  small_company: "small company",
  newly_launched: "new company",
  contact_details: "shows contact details",
};

/** These never buy from a factory like ours, whatever their website says. */
const neverBuy: Partial<Record<BusinessKind, string>> = {
  manufacturer_competitor: "This is a factory that makes such products itself, so it is a competitor.",
  marketplace: "This is a marketplace where others sell. It does not buy products itself.",
  directory_or_article: "This is a list or an article about companies, not a company that buys.",
  big_chain: "This company is too large to buy from a small maker.",
  service_only: "This company sells a service and no products that you could make.",
  not_a_business: "This website does not belong to a business.",
};
export const neverBuys = (kind: BusinessKind) => Object.hasOwn(neverBuy, kind);
const whyNotShop = "This shop seems to live from other brands, so it has little need for products from you.";
export const whyNot = (kind: BusinessKind) => neverBuy[kind] ?? (kind === "shop" ? whyNotShop : null) ?? "It does not look like this company would buy your products.";
