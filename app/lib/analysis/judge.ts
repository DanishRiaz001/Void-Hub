import { looksLikeInstruction } from "@/lib/ai/evidence";
import type { JudgeAnswer, JudgeBusinessInput } from "@/lib/ai/judge-business";
import { findClues, isOrder, sentencesOf, type Clues } from "@/lib/find-buyers/business-clues";
import { neverBuys, type BusinessKind, type CouldBuy } from "@/lib/find-buyers/business-kinds";
import { inWords, soldLike } from "./judge-goods";
import { chooseKind, type Found } from "./judge-kinds";

const says: Record<BusinessKind, (goods: string) => string> = {
  own_brand: (goods) => `Sells ${goods} under its own name.`,
  shop: (goods) => `A shop that sells ${goods} from different brands.`,
  team_or_club_supplier: (goods) => `Sells ${goods} to teams, schools and clubs.`,
  print_or_promo: (goods) => `Prints or embroiders logos on ${goods} for customers.`,
  uniform_or_workwear: (goods) => `Sells work clothing such as ${goods}.`,
  distributor: (goods) => `Buys ${goods} in bulk and sells them to shops.`,
  medical_supplier: (goods) => `Sells ${goods} to clinics and hospitals.`,
  manufacturer_competitor: (goods) => `A factory that makes ${goods} for other brands.`,
  marketplace: () => "A website where many different sellers sell their goods.",
  directory_or_article: () => "A list or article about companies.",
  big_chain: () => "A large company with many stores.",
  service_only: () => "Sells a service, not goods.",
  not_a_business: () => "A website that does not sell goods.",
  unclear: (goods) => (goods === "goods" ? "The website does not say clearly what it sells." : `Sells ${goods}, but does not say whose.`),
};

/** Sentences a reader can trust as words of the website, without orders to the reader. */
const sentencesIn = (pages: JudgeBusinessInput["pages"]) =>
  pages.flatMap(({ text }) => sentencesOf(text)).filter((sentence) => !isOrder(sentence) && !looksLikeInstruction(sentence));

function couldBuy(found: Found, similar: boolean, clues: Clues): CouldBuy {
  if (neverBuys(found.kind) || clues.onlyBigBrands) return "no";
  if (found.kind === "unclear" || !similar) return "maybe";
  const sure = found.points >= 3 || found.doubts === 0;
  // A shop lives from other brands. Only its own pieces or custom work show it needs a maker.
  const needsMaker = found.kind !== "shop" || clues.signals.some((signal) => ["own_label", "custom_work", "asks_for_suppliers"].includes(signal));
  return sure && needsMaker ? "yes" : "maybe";
}

/** Judges a website by rules only, in the form the AI fills in. settle() in judge-business.ts still has the last word. */
export function analyseBusiness({ pages, companyDomain, product }: JudgeBusinessInput): JudgeAnswer {
  const clues = findClues(pages, companyDomain, product);
  const sentences = sentencesIn(pages);
  const text = sentences.join("\n");
  const found = chooseKind(sentences, clues);
  const similar = !neverBuys(found.kind) && (clues.signals.includes("similar_products") || soldLike(product, text));
  return {
    what_it_does: inWords(says[found.kind], text, found.kind === "uniform_or_workwear" ? ["workwear", "uniforms"] : []),
    own_label: found.kind === "own_brand" || clues.signals.includes("own_label"),
    similar_products: similar,
    small_company: found.kind !== "big_chain" && clues.signals.includes("small_company"),
    kind: found.kind,
    quote: found.quote,
    could_buy: couldBuy(found, similar, clues),
  };
}
