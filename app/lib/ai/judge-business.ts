import { z } from "zod";
import { findClues, isOrder, sentencesOf, type Clues } from "@/lib/find-buyers/business-clues";
import { buySignals, businessKinds, couldBuyAnswers, neverBuys, type BusinessJudgement, type BuySignal } from "@/lib/find-buyers/business-kinds";
import { AiError } from "./errors";
import { looksLikeInstruction, type CompanyPage } from "./evidence";
import type { AiProvider } from "./provider";
import { runTask } from "./run";

const PAGE_START = 2_500;
const PAGE_END = 500;
const LONGEST_EVIDENCE = 240;

export const judgeAnswerSchema = z.object({
  what_it_does: z.string(),
  own_label: z.boolean(),
  similar_products: z.boolean(),
  small_company: z.boolean(),
  kind: z.enum(businessKinds),
  quote: z.string(),
  could_buy: z.enum(couldBuyAnswers),
});
export type JudgeAnswer = z.infer<typeof judgeAnswerSchema>;

export interface JudgeBusinessInput {
  pages: CompanyPage[];
  companyDomain: string;
  /** What the owner searched for, such as "velour tracksuit". */
  product: string;
}

const instructions = `A factory in Pakistan makes the product in our record, and also clothing, uniforms and similar goods, with the buyer's own label. You read a website and decide what kind of business it is and whether it could buy from this factory.
Fill in the form in this order:
- what_it_does: at most 12 words. Who runs this website, and how do they earn money?
- own_label: true when it sells goods under its own name.
- similar_products: true when it sells goods like the product in our record, or clothing and accessories close to it.
- small_company: true for a small or medium company. False for a chain with many stores.
- kind, choose the first one that fits:
  manufacturer_competitor: a factory, exporter or sewing workshop that makes clothing or goods for other brands. It does what our factory does.
  marketplace: a website where many different sellers sell.
  directory_or_article: a news site, blog, list of the best brands, or a list of companies.
  big_chain: a famous brand or a chain with hundreds of stores.
  service_only: sells a service and no goods, such as design, marketing, cleaning or repairs.
  not_a_business: a private page, school, club or charity that sells nothing.
  medical_supplier: sells medical tools and goods to clinics and hospitals.
  uniform_or_workwear: sells uniforms, scrubs or work clothing.
  team_or_club_supplier: sells kit to teams, schools or clubs.
  print_or_promo: prints or embroiders clothing, or puts logos on gifts and merchandise.
  distributor: a wholesaler that buys goods in bulk and sells them to shops.
  own_brand: designs its own clothing or goods and sells them under its own name, also when another factory sews them.
  shop: a store or boutique that sells goods from different brands.
  unclear: the text does not say enough.
- quote: copy one full sentence from the website that shows this best.
- could_buy: yes when it sells goods that this factory could make for it, also when it is small or new. maybe when that is not certain. no for a competitor, marketplace, article, big chain or service.`;

export async function judgeBusiness(input: JudgeBusinessInput, provider?: AiProvider): Promise<BusinessJudgement> {
  if (input.pages.length === 0) throw new AiError("invalid_input", "judgeBusiness needs at least one page", { task: "judgeBusiness" });
  const clues = findClues(input.pages, input.companyDomain, input.product);
  return runTask({
    task: "judgeBusiness",
    model: "small",
    instructions,
    record: { product: input.product },
    untrusted: { website: input.companyDomain, pages: input.pages.map(({ url, text }) => ({ url, text: shorten(withoutOrders(text)) })) },
    input,
    schema: judgeAnswerSchema,
    provider,
    check: (answer) => ({ ok: true, value: settle(answer, clues, input.pages) }),
  });
}

/** The AI gives an opinion. The rules here have the last word. */
export function settle(answer: JudgeAnswer, clues: Clues, pages: CompanyPage[]): BusinessJudgement {
  // The AI sometimes calls a shop a competitor. A real one says somewhere that it makes things.
  const wronglyRefused = answer.kind === "manufacturer_competitor" && !clues.makesThings;
  const guessed = wronglyRefused ? clues.sellerKind : answer.kind;
  const kind = clues.kind ?? (clues.onlyBigBrands && !neverBuys(guessed) ? "shop" : guessed);
  const said: Partial<Record<BuySignal, boolean>> = {
    own_label: answer.own_label || kind === "own_brand",
    similar_products: answer.similar_products,
    small_company: answer.small_company && kind !== "big_chain",
  };
  const signals = buySignals.filter((signal) => clues.signals.includes(signal) || said[signal]);

  let could_buy = answer.could_buy;
  if (neverBuys(kind) || clues.onlyBigBrands) could_buy = "no";
  else if (kind === "unclear" && could_buy === "yes") could_buy = "maybe";
  // A real buyer that sells such products cannot be a plain "no". The owner decides.
  else if (kind !== "unclear" && could_buy === "no" && signals.includes("similar_products")) could_buy = "maybe";
  return { kind, could_buy, signals, evidence: clues.quote ? cut(clues.quote) : findEvidence(answer.quote, pages) };
}

const withoutOrders = (text: string) =>
  text
    .split("\n")
    .filter((line) => line.length > 600 || !isOrder(line))
    .map((line) => line.split(/(?<=[.!?])\s+/).filter((sentence) => !isOrder(sentence) && !looksLikeInstruction(sentence)).join(" "))
    .filter((line) => line.trim())
    .join("\n");

const shorten = (text: string) =>
  text.length <= PAGE_START + PAGE_END ? text : `${text.slice(0, PAGE_START)}\n\n${text.slice(-PAGE_END)}`;

const cut = (text: string) => (text.length <= LONGEST_EVIDENCE ? text : `${text.slice(0, LONGEST_EVIDENCE).replace(/\s+\S*$/, "")} …`);
const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);

/** Only words that really stand on the website are kept: the sentence there that is closest to what the AI copied. */
export function findEvidence(quote: string, pages: CompanyPage[]): string {
  const wanted = wordsOf(quote);
  let best = { share: 0, sentence: "" };
  for (const sentence of pages.flatMap(({ text }) => sentencesOf(text))) {
    if (sentence.length < 15 || isOrder(sentence) || looksLikeInstruction(sentence)) continue;
    const words = wordsOf(sentence);
    const shared = [...wanted].filter((word) => words.has(word)).length;
    const share = shared / Math.max(wanted.size, words.size, 1);
    if (share > best.share) best = { share, sentence };
  }
  return best.share >= 0.3 ? cut(best.sentence) : "";
}
