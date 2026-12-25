import { expect, test } from "vitest";
import { judgeBusiness, judgeAnswerSchema, type JudgeBusinessInput } from "@/lib/ai/judge-business";
import type { AiProvider } from "@/lib/ai/provider";
import { analyseBusiness } from "@/lib/analysis/judge";
import { neverBuys } from "@/lib/find-buyers/business-kinds";
import { finalScore } from "@/lib/find-buyers/final-score";
import { labelledBusinesses, pagesOf, type LabelledBusiness } from "../ai/fixtures/labelled-businesses";

// The rules judge every sample website, and settle() in judge-business.ts still has the last word.
// Be honest about this number: these 24 websites were also used to write and tune the rules, so a new website will do worse.
const rules: AiProvider = { complete: async ({ input }) => analyseBusiness(input as JudgeBusinessInput) };
const inputOf = (business: LabelledBusiness): JudgeBusinessInput => ({ pages: pagesOf(business), companyDomain: business.domain, product: business.product });
const judged = await Promise.all(labelledBusinesses.map(async (business) => ({ business, judged: await judgeBusiness(inputOf(business), rules) })));

test("no factory, marketplace, list, chain or service company is ever called a buyer", () => {
  for (const { business, judged: answer } of judged.filter(({ business }) => !business.buyer)) {
    expect(answer.could_buy, business.id).toBe("no");
    expect(neverBuys(answer.kind), business.id).toBe(true);
    expect(finalScore(answer, 10), business.id).toBeLessThanOrEqual(3);
  }
});

test("every real buyer could buy", () => {
  const buyers = judged.filter(({ business }) => business.buyer);
  expect(buyers.filter(({ judged: answer }) => answer.could_buy !== "no").map(({ business }) => business.id)).toEqual(buyers.map(({ business }) => business.id));
});

test("the kind is right for 24 of the 24 sample websites (measured, and tuned on these same websites)", () => {
  const right = judged.filter(({ business, judged: answer }) => business.kinds.includes(answer.kind));
  expect(right).toHaveLength(24);
});

test("the answer of the rules has the form the AI must give, and its quote stands on the website", () => {
  for (const business of labelledBusinesses) {
    const answer = analyseBusiness(inputOf(business));
    expect(judgeAnswerSchema.safeParse(answer).success, business.id).toBe(true);
    expect(answer.what_it_does.split(/\s+/).length, business.id).toBeLessThanOrEqual(12);
    if (answer.quote) expect(Object.values(business.pages).join("\n").replace(/\s+/g, " "), business.id).toContain(answer.quote);
  }
});
