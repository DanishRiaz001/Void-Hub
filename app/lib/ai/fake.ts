import type { AiTask } from "./errors";
import { fakeCheckMessage } from "./fake-check-message";
import { fakeJudgeBusiness } from "./fake-judge-business";
import { emailsIn, hostOf } from "./evidence";
import { PLACEHOLDERS } from "./draft-rules";
import type { AnswerDraft, DraftAnswerInput } from "./draft-answer";
import type { ProductRecord } from "./product";
import type { AiProvider } from "./provider";
import type { CompanyContact, CompanyFacts, ReadCompanyInput } from "./read-company";
import type { FitScore, ScoreFitInput } from "./score-fit";
import type { SortedReply, SortReplyInput } from "./sort-reply";
import type { MessageDraft, WriteMessageInput } from "./write-message";

const SELLS = /\b(hoodies?|tracksuits?|streetwear|clothing|apparel|t-?shirts?|jackets?|uniforms?|scrubs|sweatshirts?|motorbike)\b/i;

function fakeReadCompany({ pages, companyDomain }: ReadCompanyInput): CompanyFacts {
  const text = pages.map((page) => page.text).join("\n");
  const contacts: CompanyContact[] = pages.flatMap((page): CompanyContact[] => {
    const mailto = (page.links ?? []).filter((link) => /^mailto:/i.test(link)).join("\n");
    const phone = page.text.match(/\+?\(?\d[\d ().-]{7,16}\d/)?.[0] ?? null;
    const social = (page.links ?? []).find((link) => /instagram|facebook|linkedin/i.test(link)) ?? null;
    const person = page.text.match(/\b(owner|founder|buyer)\b(?: is)?[,:]?\s+(\p{Lu}\p{L}+ \p{Lu}\p{L}+)/u);
    const empty = { full_name: person?.[2] ?? null, role: person?.[1] ?? null, phone, social_url: social, source_url: page.url };
    const emails = [...new Set(emailsIn(`${page.text}\n${mailto}`).map((found) => found.email))];
    if (emails.length === 0) return person || phone || social ? [{ ...empty, email: null }] : [];
    return emails.map((email, index) => (index === 0 ? { ...empty, email } : { ...empty, full_name: null, role: null, email }));
  });
  return {
    company_name: text.split("\n").find((line) => line.trim())?.trim().slice(0, 60) || companyDomain || hostOf(pages[0].url),
    country: /\b(USA|United States)\b/.test(text) ? "US" : /\bGermany\b/.test(text) ? "DE" : null,
    city: text.match(/\b(\p{Lu}\p{L}+(?: \p{Lu}\p{L}+)?), [A-Z]{2} \d{5}\b/u)?.[1] ?? null,
    buyer_type: SELLS.test(text) ? "clothing brand" : null,
    what_they_sell: text.split(/(?<=[.!?])\s+|\n/).find((sentence) => SELLS.test(sentence))?.trim() ?? null,
    contacts,
  };
}

function fakeScoreFit({ company, products }: ScoreFitInput): FitScore {
  const sells = company.what_they_sell ?? "";
  const score = /\b(big brands|outlet|resell\w*|manufacturer)\b/i.test(sells) ? 2 : SELLS.test(sells) ? 9 : 5;
  const best = products.find((product) => product.name.toLowerCase().split(/\s+/).some((word) => word.length > 3 && sells.toLowerCase().includes(word)));
  return {
    fit_score: score,
    fit_reason: sells ? `The website says: ${sells.replace(/\s+/g, " ").slice(0, 200)}` : "The website does not say what they sell.",
    best_product_id: (best ?? products[0]).id,
  };
}

function offerLine(product: ProductRecord): string {
  const tiers = [...product.price_tiers].sort((a, b) => a.min_quantity - b.min_quantity);
  const quantity = Math.max(tiers[0]?.min_quantity ?? 0, product.minimum_order ?? 0);
  const tier = tiers.findLast((candidate) => candidate.min_quantity <= quantity);
  return tier
    ? `Our price is ${product.currency} ${tier.unit_price} per piece for ${quantity} pieces.`
    : `Our price is ${PLACEHOLDERS.price} per piece.`;
}

function fakeWriteMessage({ company, contactName, product, step, senderName }: WriteMessageInput): MessageDraft {
  const detail = company.what_they_sell?.match(/\p{L}+(?:[ -]\p{L}+){0,5}/u)?.[0] ?? "";
  const opening = {
    1: "I am writing to you for the first time, because our work may be useful to your brand.",
    2: "I wrote to you a short while ago and would like to follow up politely on that message.",
    3: "This is my last message, and I will not write again unless you reply to me.",
  }[step];
  return {
    website_detail: detail,
    subject: `${product.name} for ${company.company_name}`.slice(0, 120),
    body: `Hello ${contactName ?? company.company_name},

${opening} On your website I read this: "${detail}". We make our ${product.name} in Pakistan and put your own label on every piece. ${offerLine(product)} You can check the fabric and the stitching on a sample before you decide on anything larger. Would you like me to send you more details?

Kind regards,
${senderName}`,
  };
}

function fakeSortReply({ text }: SortReplyInput): SortedReply {
  const rules: [RegExp, SortedReply["label"]][] = [
    [/out of (?:the )?office|automatic reply|auto-?reply|on (?:annual )?leave/i, "auto_reply"],
    [/not interested|no thank|no, thank|not for us|already have a supplier/i, "not_interested"],
    [/later|next (?:month|year|season|spring|autumn)|in a few months|not right now/i, "later"],
    [/interested|send me|sounds good|let's talk|we would like/i, "interested"],
  ];
  const asks: [RegExp, SortedReply["asks_for"]][] = [
    [/price|cost|quote|how much/i, "price"],
    [/sample/i, "sample"],
    [/catalog/i, "catalogue"],
    [/\bcall\b|phone/i, "call"],
  ];
  const label = rules.find(([pattern]) => pattern.test(text))?.[1] ?? "question";
  return {
    label,
    summary: `Sample summary for a reply sorted as ${label.replace("_", " ")}.`,
    asks_for: asks.find(([pattern]) => pattern.test(text))?.[1] ?? "other",
  };
}

function fakeDraftAnswer({ product, senderName, contactName }: DraftAnswerInput): AnswerDraft {
  return {
    subject: `Your question about our ${product.name}`,
    body: `Hello ${contactName ?? "there"},

Thank you for your reply. We make our ${product.name} in Pakistan, and each piece can carry your own label and your own colours. ${offerLine(product)} I will check anything that I have not answered here and come back to you with a clear reply. You can look at a sample first, so that you can judge the fabric and stitching yourself. Shall I prepare a sample for you?

Kind regards,
${senderName}`,
  };
}

export const fakeAiProvider: AiProvider = {
  async complete({ task, input }) {
    const answers: Record<AiTask, () => unknown> = {
      readCompany: () => fakeReadCompany(input as ReadCompanyInput),
      scoreFit: () => fakeScoreFit(input as ScoreFitInput),
      writeMessage: () => fakeWriteMessage(input as WriteMessageInput),
      sortReply: () => fakeSortReply(input as SortReplyInput),
      draftAnswer: () => fakeDraftAnswer(input as DraftAnswerInput),
      checkMessage: () => fakeCheckMessage(),
      judgeBusiness: () => fakeJudgeBusiness(),
    };
    return answers[task]();
  },
};
