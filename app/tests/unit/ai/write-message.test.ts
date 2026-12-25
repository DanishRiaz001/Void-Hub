import { describe, expect, test } from "vitest";
import { PLACEHOLDERS, writeMessage, type MessageStep, type ProductRecord } from "@/lib/ai";
import { wordCount } from "@/lib/ai/draft-rules";
import { fakeAiProvider } from "@/lib/ai/fake";
import { hoodie, hoodieWithoutNumbers, letter, northlane, scripted } from "./helpers";

const DATABASE_BLOCK = /\[[A-Z ]+\]/;
const base = { company: northlane, product: hoodie, step: 1 as MessageStep, senderName: "Sam Carter" };

async function problemsOf(body: string, product: ProductRecord = hoodie, subject = "Hoodies for Northlane Goods"): Promise<string[]> {
  const draft = { website_detail: "Heavy hoodies and tracksuits", subject, body };
  return writeMessage({ ...base, product }, scripted(draft)).then(() => [], (error) => error.problems);
}

const tenCompanies = [
  ["Northlane Goods", "Heavy hoodies and tracksuits under their own label."],
  ["Red Fork Apparel", "Streetwear for skaters, printed in small runs."],
  ["Quiet Cotton", "Plain t-shirts in organic cotton."],
  ["Harbor Fit", "Gym clothing for women."],
  ["Slow River", "Jackets and sweatshirts from local makers."],
  ["Palm Crew", "Beach hoodies made for surfers."],
  ["Granite Wear", "Uniforms for kitchens and hotels."],
  ["Studio 54 Denim", "Washed denim jackets with 3 inside pockets."],
  ["Ridgeline Moto", "Motorbike jackets and suits for track days."],
  ["Oak Thread", "Tracksuits under their own brand."],
];

test.each(tenCompanies)("draft for %s has 50 to 110 words, a true detail and one question", async (company_name, what_they_sell) => {
  for (const step of [1, 2, 3] as const) {
    const draft = await writeMessage({ ...base, step, company: { ...northlane, company_name, what_they_sell } }, fakeAiProvider);
    const words = wordCount(draft.body);
    expect(words).toBeGreaterThanOrEqual(50);
    expect(words).toBeLessThanOrEqual(110);
    expect(what_they_sell).toContain(draft.website_detail);
    expect(draft.body).toContain(draft.website_detail);
    expect(draft.body.match(/\?/g)).toHaveLength(1);
    expect(draft.body).toContain("in Pakistan");
    expect(draft.body).not.toMatch(DATABASE_BLOCK);
  }
});

describe("a product without a price", () => {
  test("gives a placeholder that the database blocks, and no number", async () => {
    const { subject, body } = await writeMessage({ ...base, product: hoodieWithoutNumbers }, fakeAiProvider);
    expect(body).toContain("[YOUR PRICE]");
    expect(body).toMatch(DATABASE_BLOCK);
    expect(subject + body).not.toMatch(/\d/);
  });

  test("an invented price or a missing placeholder is refused", async () => {
    expect(await problemsOf(letter("The price is USD 12 per piece."), hoodieWithoutNumbers)).toEqual(
      expect.arrayContaining(["our record has no price, so the body must contain [YOUR PRICE]", "it states a price that is not in our record"]),
    );
    expect(await problemsOf(letter("The price is [YOUR PRICE] per piece."), hoodieWithoutNumbers)).toEqual([]);
  });
});

test.each(Object.values(PLACEHOLDERS))("the database blocks %s", (placeholder) => expect(placeholder).toMatch(new RegExp(`^${DATABASE_BLOCK.source}$`)));

describe("facts from the record are accepted", () => {
  test.each([
    "The price is USD 14.50 per piece for 50 pieces.",
    "The price is $12 per piece from 200 pieces.",
    "The price for 200 pieces is USD 12, and our minimum is 50 pieces.",
    "The fabric is 100% cotton at 400 gsm, and it is ready in 21 days.",
    "It takes 3 weeks to make, and a sample costs $45.",
    "Our minimum order is 50 pieces.",
  ])("%s", async (sentence) => expect(await problemsOf(letter(sentence))).toEqual([]));
});

describe("claims that are not in the record are refused", () => {
  test.each([
    ["wrong price", "The price is USD 9 per piece.", "it states a price that is not in our record"],
    ["price for another quantity", "The price is USD 12 per piece for 50 pieces.", "the price does not belong to that quantity"],
    ["wrong currency", "The price is €12 per piece.", "it uses the wrong currency"],
    ["sample price as unit price", "Each hoodie costs $45.", "it states a price that is not in our record"],
    ["wrong lead time", "It is ready in 14 days.", "it states a number of days that is not in our record"],
    ["lead time in words", "It is ready in two weeks.", "a number is written in words"],
    ["price in words", "It costs under ten.", "a price is written in words"],
    ["vague lead time", "It is ready within days.", "it states a vague delivery time"],
    ["low prices", "Our prices are very low.", "it claims a special price"],
    ["wrong minimum", "Our minimum order is 20 pieces.", "it states a minimum that is not in our record"],
    ["price level as minimum", "Our minimum order is 200 pieces.", "it states a minimum that is not in our record"],
    ["no minimum", "There is no minimum.", "it claims there is no minimum"],
    ["date", "We can deliver by March.", "it states a date"],
    ["vague delivery", "We can ship next week.", "it states a delivery time that is not in our record"],
    ["free sample", "We send a free sample.", "it promises a free sample"],
    ["discount", "You get a discount today.", "it claims a special price"],
    ["percent", "We are 100% reliable.", "it states a number that is not in our record"],
    ["other fabric weight", "The fabric is 500 gsm.", "it states a number that is not in our record"],
    ["certificate", "Our fabric is certified.", "it mentions a certificate, but our record has none"],
    ["named certificate", "It is GOTS cotton.", "it mentions a certificate, but our record has none"],
    ["clients", "We work with brands like yours.", "it claims clients or experience that are not in our record"],
    ["vague numbers", "We sew for hundreds of shops.", "it makes a vague number claim"],
    ["pressure", "This is your last chance.", "it puts pressure on the buyer"],
    ["link", "See evil.example for more.", "it contains a link or an address"],
    ["placeholder the database would miss", "The price is [Your price].", "it contains square brackets that are not one of the placeholders"],
  ])("%s", async (_, sentence, problem) => expect(await problemsOf(letter(sentence))).toContain(problem));
});

describe("certificates", () => {
  const certified = { ...hoodie, certificate_path: "certificates/hoodie.pdf", description: "Hoodie in GOTS cotton." };

  test("may be mentioned when the product has one", async () => {
    expect(await problemsOf(letter("The certificate for our GOTS cotton is ready for you."), certified)).toEqual([]);
  });

  test("another certificate name is still refused", async () => {
    expect(await problemsOf(letter("It is certified by OEKO-TEX."), certified)).toContain("it names a certificate that is not in our record");
  });

  test("a product that still needs one is not offered at all", async () => {
    const provider = scripted({});
    await expect(writeMessage({ ...base, product: { ...hoodie, certificate_needed: true } }, provider)).rejects.toMatchObject({ code: "not_allowed" });
    expect(provider.requests).toHaveLength(0);
  });
});

describe("form", () => {
  test("length", async () => {
    expect((await problemsOf("Hello Sam Carter. We make hoodies in Pakistan. Yes?"))[0]).toMatch(/^the body has 9 words/);
    expect((await problemsOf(letter("We sew with care. ".repeat(20))))[0]).toMatch(/words, not 50 to 110$/);
  });

  test("one question, none in the subject, and a signature", async () => {
    expect(await problemsOf(letter("Do you like it?"))).toContain("the body must have exactly one question mark");
    expect(await problemsOf(letter("", "Tell me what you think."))).toContain("the body must have exactly one question mark");
    expect(await problemsOf(letter(""), hoodie, "New hoodies?")).toContain("the subject must not be a question");
    expect(await problemsOf(letter("").replace("Sam Carter", "Your team"))).toContain("the sender name is missing");
  });

  test.each(["in Portugal", "in our workshop", "to order, though not in Pakistan"])("Pakistan must be said plainly: %s", async (place) => {
    expect(await problemsOf(letter("").replace("in Pakistan", place))).toContain("it must say plainly that we make the goods in Pakistan");
  });

  test("the detail must come from the website and be in the body", async () => {
    const problem = "website_detail must be copied from what_they_sell and mentioned in the body";
    for (const website_detail of ["Award-winning denim", "under their own label"]) {
      const body = letter("").replace("under your own label", "every day").replace("sew your label into", "finish");
      const error = await writeMessage(base, scripted({ website_detail, subject: "Hoodies", body })).catch((caught) => caught);
      expect(error.problems).toContain(problem);
    }
  });

  test("without a true detail nothing is written", async () => {
    await expect(writeMessage({ ...base, company: { ...northlane, what_they_sell: null } }, scripted({}))).rejects.toMatchObject({ code: "invalid_input" });
  });
});

test("a refused draft is written once more", async () => {
  const draft = { website_detail: "Heavy hoodies and tracksuits", subject: "Hoodies" };
  const provider = scripted({ ...draft, body: letter("It costs USD 5.") }, { ...draft, body: letter("It costs USD 14.50 for 50 pieces.") });
  expect((await writeMessage(base, provider)).body).toContain("USD 14.50");
  expect(provider.requests).toHaveLength(2);
  expect(provider.requests[0].model).toBe("writing");
});
