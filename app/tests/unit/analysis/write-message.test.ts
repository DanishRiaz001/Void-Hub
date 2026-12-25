import { describe, expect, test } from "vitest";
import type { AiProvider } from "@/lib/ai";
import { wordCount } from "@/lib/ai/draft-rules";
import { fakeAiProvider } from "@/lib/ai/fake";
import type { ProductRecord } from "@/lib/ai/product";
import { writeMessage, type MessageStep, type WriteMessageInput } from "@/lib/ai/write-message";
import { writeFromTemplate } from "@/lib/analysis/write-message";
import { codeFindings } from "@/lib/drafts/rules";
import { scoreDraft } from "@/lib/drafts/score";
import { hoodie, hoodieWithoutNumbers } from "../ai/helpers";

const templates: AiProvider = { complete: async ({ input }) => writeFromTemplate(input as WriteMessageInput) };
const steps: MessageStep[] = [1, 2, 3];

const lostSouls = {
  company_name: "LOST SOULS",
  country: "US",
  city: null,
  buyer_type: "streetwear brand",
  what_they_sell:
    "Streetwear: heavyweight hoodies and sweats (400–500 GSM), acid wash camo zip-ups, matching sets, graphic tees and rhinestone denim",
};

const buyers: [string, string, string | null][] = [
  ["LOST SOULS", lostSouls.what_they_sell, null],
  ["Shop Co", "All Clothing T-Shirts & Tops Shorts Hoodies & Sweatshirts Jackets Pants Accessories Sale", "Sales Team"],
  ["UN:IK Clothing", "UN:IK Clothing | Independent Streetwear & Collaborations Clothing – International Store", null],
  ["Northlane Goods", "Heavy hoodies and tracksuits under their own label.", "Jonah Reyes"],
  ["Studio 54 Denim", "Washed denim jackets with 3 inside pockets.", "info@studio54.example"],
  ["Oak Thread", "We sell tracksuits under our own brand in Denver, CO 80202, USA.", "Dana Holt"],
  ["Granite Wear", "Uniforms for kitchens and hotels.", null],
  ["Quiet Rooms", "We are a creative studio for independent designers and makers.", null],
];

// A product whose record has no numbers at all, so any digit in the email would come from the website.
const noNumbers: ProductRecord = { ...hoodieWithoutNumbers, description: "Boxy hoodie with a double-lined hood.", fabric: "cotton fleece" };
const products: [string, ProductRecord][] = [["with price tiers", hoodie], ["without a price", hoodieWithoutNumbers], ["with no numbers", noNumbers]];

const input = (company_name: string, what_they_sell: string, contactName: string | null, product: ProductRecord, step: MessageStep): WriteMessageInput => ({
  company: { ...lostSouls, company_name, what_they_sell },
  contactName,
  product,
  step,
  senderName: "Sam Carter",
});
const withoutGreeting = (body: string) => body.split("\n").slice(1).join("\n");

describe.each(products)("a product %s", (_, product) => {
  test.each(buyers)("%s passes writeMessage's own check in every step", async (company, sells, contact) => {
    for (const step of steps) {
      const draft = await writeMessage(input(company, sells, contact, product, step), templates);
      const words = wordCount(draft.body);
      expect(words).toBeGreaterThanOrEqual(50);
      expect(words).toBeLessThanOrEqual(110);
      expect(sells).toContain(draft.website_detail);
      expect(draft.body.toLowerCase()).toContain(draft.website_detail.toLowerCase());
      expect(draft.body.match(/\?/g)).toHaveLength(1);
      expect(draft.body).toMatch(/\bin Pakistan\b/i);
      expect(draft.body.trim().endsWith("Sam Carter")).toBe(true);
      expect(draft.subject).not.toMatch(/\?|^\s*(re|fwd?)\s*:/i);
      expect(draft.subject.length).toBeLessThanOrEqual(70);
      if (product.price_tiers.length === 0) expect(draft.body).toContain("[YOUR PRICE]");
      else expect(draft.body).not.toContain("[YOUR PRICE]");
    }
  });
});

test.each(buyers)("no number from the website reaches the email: %s", async (company, sells, contact) => {
  for (const step of steps) {
    const { subject, body } = await writeMessage(input(company, sells, contact, noNumbers, step), templates);
    expect(`${subject}\n${withoutGreeting(body)}`).not.toMatch(/\d/);
  }
});

test("prices and pieces come from the record", async () => {
  const { body } = await writeMessage(input("LOST SOULS", lostSouls.what_they_sell, null, hoodie, 1), templates);
  expect(body).toMatch(/USD 14\.50 per piece/);
  expect(body).toMatch(/50 pieces/);
  for (const number of withoutGreeting(body).match(/\d+(?:\.\d+)?/g) ?? []) expect(["14.50", "50", "45", "400"]).toContain(number);
});

describe("the greeting", () => {
  test("a person gets their first name", async () => {
    const { body } = await writeMessage(input("Northlane Goods", "Heavy hoodies and tracksuits under their own label.", "Jonah Reyes", hoodie, 1), templates);
    expect(body.split("\n")[0]).toBe("Hello Jonah,");
  });

  test.each([null, "Sales Team", "info@lostsouls.example", "Chief Executive Officer"])("%s gets the company name", async (contact) => {
    const { body } = await writeMessage(input("LOST SOULS", lostSouls.what_they_sell, contact, hoodie, 1), templates);
    expect(body.split("\n")[0]).toBe("Hello Lost Souls team,");
    expect(body).not.toMatch(/@|Sales Team|Chief/);
  });
});

describe("the three steps", () => {
  const draftsFor = (company: string) => Promise.all(steps.map((step) => writeMessage(input(company, lostSouls.what_they_sell, null, hoodie, step), templates)));

  test("say what they are, and the last one says we will not write again unless they reply", async () => {
    const [first, second, last] = await draftsFor("LOST SOULS");
    expect(first.body).not.toMatch(/earlier|again|last/i);
    expect(second.body).toMatch(/earlier message|writing again|sent you earlier/);
    expect(last.body).toMatch(/will not write again (?:after this )?unless you reply/);
    expect(new Set([first.body, second.body, last.body]).size).toBe(3);
  });

  test("keep one subject, because a follow-up stays in the same conversation", async () => {
    const drafts = await draftsFor("LOST SOULS");
    expect(new Set(drafts.map((draft) => draft.subject)).size).toBe(1);
  });

  test("give the same words to the same company every time, and other words to its neighbours", async () => {
    const names = ["LOST SOULS", "Night Shift", "Ridge Club", "Quiet Thread", "Palm Crew", "Ninth Pier", "Red Fork", "Oak Thread"];
    for (const step of steps) {
      const bodies = await Promise.all(names.map(async (name) => withoutGreeting((await writeMessage(input(name, lostSouls.what_they_sell, null, hoodie, step), templates)).body)));
      expect(new Set(bodies).size).toBeGreaterThanOrEqual(5);
    }
    const again = await draftsFor("LOST SOULS");
    expect(again).toEqual(await draftsFor("LOST SOULS"));
  });
});

test("our fixed tips give another version that still passes the check", async () => {
  const tips = ["Say in one sentence why this product suits what they sell.", "End with one easy question that they can answer in a few words."];
  const plain = await writeMessage(input("LOST SOULS", lostSouls.what_they_sell, null, hoodie, 1), templates);
  const guided = await writeMessage({ ...input("LOST SOULS", lostSouls.what_they_sell, null, hoodie, 1), guidance: tips }, templates);
  expect(guided.body).not.toBe(plain.body);
  expect(guided.body).toMatch(/so our Heavy Hoodie could suit your range/);
});

test("pure menu noise gives no detail, so the check refuses it as it refuses a missing detail", async () => {
  const error = await writeMessage(input("Acme", "Shop All | New Arrivals | Sale", null, hoodie, 1), templates).catch((caught) => caught);
  expect(error).toMatchObject({ code: "invalid_output" });
  expect(error.problems).toContain("website_detail must be copied from what_they_sell and mentioned in the body");
});

describe("the email checker's score is not capped by a code rule", () => {
  test.each(products)("a product %s", async (_, product) => {
    for (const [company, sells, contact] of buyers) {
      for (const step of steps) {
        const { subject, body } = await writeMessage(input(company, sells, contact, product, step), templates);
        const rules = { subject, body, step, product, senderName: "Sam Carter", buyer: { company, person: contact, whatTheySell: sells } };
        const findings = codeFindings(rules);
        expect([company, step, findings.hard, findings.weak]).toEqual([company, step, [], []]);
        const score = await scoreDraft({ ...rules, buyerType: "streetwear brand" }, fakeAiProvider);
        expect(score.wording).toBe(10);
        // Only the owner can fill in a missing price, so that alone holds the score at 4.
        expect(score.score).toBe(product.price_tiers.length ? 10 : 4);
      }
    }
  });
});

test("the fabric reads as part of the sentence, and brand names of fabrics keep their capital", async () => {
  const { writeFromTemplate } = await import("@/lib/analysis/write-message");
  const company = { company_name: "Lost Souls", country: null, city: null, buyer_type: "streetwear brand", what_they_sell: "Streetwear: heavyweight hoodies and sweats" };
  const base = { company, step: 1 as const, senderName: "Sam Carter", contactName: null };
  const plain = { id: "p1", name: "Heavy Hoodie", category: "clothing", description: "", fabric: "Cotton fleece, 400 gsm", sizes: [], minimum_order: 50, sample_price: 0, currency: "USD", lead_time_days: null, certificate_needed: false, certificate_path: null, is_active: true, price_tiers: [{ min_quantity: 50, unit_price: 18 }] };
  const bodies = [writeFromTemplate({ ...base, product: plain } as never).body, writeFromTemplate({ ...base, product: { ...plain, fabric: "Cordura 500D" } } as never).body];
  expect(bodies[0]).not.toContain("made from Cotton");
  if (bodies[0].includes("made from")) expect(bodies[0]).toContain("made from cotton fleece");
  if (bodies[1].includes("made from")) expect(bodies[1]).toContain("made from Cordura");
});
