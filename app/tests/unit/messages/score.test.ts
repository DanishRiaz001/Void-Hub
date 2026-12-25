import { describe, expect, test } from "vitest";
import { fakeCheckMessage } from "@/lib/ai/fake-check-message";
import { codeFindings, detailWords, greetedName, namesAnotherCompany, sameName, tips, type RuleInput } from "@/lib/drafts/rules";
import { blend } from "@/lib/drafts/score";
import { checkOf, isWeak, scoreText } from "@/lib/messages/check";
import { sampleEmails } from "../ai/fixtures/sample-emails";

const yes = fakeCheckMessage();
const sample = (part: string) => sampleEmails.find(({ id }) => id.includes(part))!.email;
const good = sample("skate hoodies");
const score = (change: Partial<RuleInput> = {}, marks: Partial<typeof yes> = {}) =>
  blend({ ...yes, ...marks }, codeFindings({ ...good, ...change }));
const replace = (from: string, to: string) => ({ body: good.body.replace(from, to) });

const noDetail = replace("that you print heavy hoodies for skaters in small runs under your own label", "your business and like it").body;

describe("sample emails, when the AI likes everything", () => {
  test.each(sampleEmails.filter((item) => item.good))("$id passes the code checks", ({ email }) => {
    expect(blend(yes, codeFindings(email))).toEqual({ score: 10, wording: 10, tips: [] });
  });
  test.each(sampleEmails.filter((item) => !item.good && !item.id.includes("does not fit")))("$id still scores under 7", ({ email }) => {
    const { score: result, tips: given } = blend(yes, codeFindings(email));
    expect(result).toBeLessThanOrEqual(4);
    expect(given.length).toBeGreaterThan(0);
  });
  test("only the AI can see that a product does not fit", () => {
    const wrong = codeFindings(sample("does not fit"));
    expect(blend({ ...yes, buyer_would_use_it: "no" }, wrong)).toMatchObject({ score: 6, tips: [tips.otherProduct] });
  });
});

describe("hard failures cap the score at 4", () => {
  test.each([
    ["another person", replace("Hello Avery", "Hello Marco"), tips.person],
    ["another company", { subject: "Blank hoodies for Falcon Riders" }, tips.company],
    ["no detail from the website", { body: noDetail.replace("test a print on it", "feel it") }, tips.detail],
    ["a price that is not in Products", replace("USD 18", "USD 12"), tips.numbers],
    ["two questions", replace("minimum.", "minimum. Is that fine?"), tips.oneQuestion],
    ["no sender name", replace("Sam Carter", "The team"), tips.sender],
    ["a link", replace("minimum.", "minimum. See www.example.com for more."), tips.link],
    ["too short", { body: "Hello Avery,\n\nYou sell hoodies. We make hoodies in Pakistan. Want one?\n\nSam Carter" }, tips.tooShort],
  ])("%s", (_, change, tip) => {
    const result = score(change);
    expect(result.score).toBeLessThanOrEqual(4);
    expect(result.tips).toContain(tip);
  });

  test("a leftover placeholder: the owner sees which one, but the wording itself is still good", () => {
    const result = score(replace("USD 18", "[YOUR PRICE]"));
    expect(result).toEqual({ score: 4, wording: 10, tips: ["Fill in [YOUR PRICE]. Only you know this value."] });
  });
  test("more failures score lower, never under 1, with at most 3 tips", () => {
    const awful = score({ subject: "RE: FREE DEAL!!!", body: "Dear Marco, buy now! Kindly reply immediately! You must hurry! Visit www.example.com" });
    expect(awful.score).toBe(1);
    expect(awful.tips).toHaveLength(3);
  });
});

describe("softer points", () => {
  test.each([
    ["Re: in a first message", { subject: "Re: Blank hoodies" }, tips.subjectReply],
    ["capital letters", { subject: "BLANK HOODIES FOR YOU" }, tips.subjectCapitals],
    ["a loud subject", { subject: "Amazing hoodies" }, tips.subject],
    ["a vague subject", { subject: "Business proposal" }, tips.subject],
  ])("%s stays under 7", (_, change, tip) => {
    const result = score(change);
    expect(isWeak(result.score)).toBe(true);
    expect(result.tips).toEqual([tip]);
  });
  test("a follow-up may say Re:, because it is in the same thread", () => {
    expect(score({ step: 2, subject: "Re: Blank hoodies for Kerb Skate Goods" }).score).toBe(10);
  });
  test("a company whose own name sounds loud is not punished", () => {
    const buyer = { ...good.buyer, company: "Free Range Skate" };
    expect(score({ buyer, subject: "Blank hoodies for Free Range Skate" }).score).toBe(10);
  });
  test("one stiff phrase costs a little", () => {
    expect(score(replace("Would you like", "Kindly tell me: would you like")).score).toBe(9);
  });
  test("a no from the AI keeps the score under 7, unless the code can see that it is wrong", () => {
    expect(score({}, { sounds_natural: "no" }).score).toBe(6);
    expect(score({}, { clear_subject: "no" }).score).toBe(10);
    expect(score({}, { easy_question: "no" }).score).toBe(9);
  });
  test("one loose word from the website is not enough when the AI sees no detail", () => {
    expect(score({ body: noDetail }, { names_true_detail: "no" })).toMatchObject({ score: 6, tips: [tips.detail] });
  });
  test("without facts from the website the check says so", () => {
    expect(score({ buyer: { ...good.buyer, whatTheySell: null } })).toMatchObject({ score: 9, tips: [tips.noFacts] });
  });
});

test("names", () => {
  expect(greetedName("Hello Avery,\n\nText")).toBe("avery");
  for (const nobody of ["Hello,\n\nText", "Hi there,", "Dear Sir or Madam,", "Hello I am Sam.", "Text without a greeting"]) expect(greetedName(nobody)).toBeNull();
  expect(sameName("Kerb team", "Kerb & Co")).toBe(true);
  expect(sameName("jo", "Jo Sample")).toBe(true);
  expect(sameName("Renée", "Renee Doe")).toBe(true);
  expect(sameName("Harbor Clothing", "Mesa Clothing")).toBe(false);
  expect(sameName("Avery", null)).toBe(false);
  expect(namesAnotherCompany({ subject: "Hoodies for Kerb Skate", body: "Kind regards" }, ["Kerb Skate Goods"])).toBe(false);
  for (const subject of ["Organic Hoodies for Your Brand", "Hoodies for Winter Season", "Blank hoodies for Your Brand"]) {
    expect(namesAnotherCompany({ subject, body: "" }, ["Kerb Skate Goods"])).toBe(false);
  }
});

test("a detail must be in a sentence about the buyer", () => {
  expect(detailWords("We make beanies.", "Beanies for skaters.")).toBe(0);
  expect(detailWords("You sell beanies to skaters.", "Beanies for skaters.")).toBe(2);
  expect(detailWords("Anything", "Their own brand")).toBeNull();
});

test("what the owner sees", () => {
  expect([10, 8, 7, 6, 5, 4, 1].map(scoreText)).toEqual([
    "Strong, 10 of 10", "Strong, 8 of 10", "Good, 7 of 10", "Could be better, 6 of 10", "Could be better, 5 of 10", "Weak, 4 of 10", "Weak, 1 of 10",
  ]);
  const row = { kind: "outreach", status: "draft", text_hash: "a", check_score: 9, check_tips: [], check_hash: "a", check_improved: false } as const;
  const shown = (change: object) => checkOf({ ...row, check_tips: [], ...change })?.state ?? null;
  expect(shown({})).toBe("done");
  expect(shown({ text_hash: "b" })).toBe("old");
  expect(shown({ check_score: null, check_hash: null })).toBe("never");
  expect(shown({ status: "approved" })).toBeNull();
  expect(shown({ kind: "reply" })).toBeNull();
});
