import { describe, expect, test } from "vitest";
import type { ProductRecord } from "@/lib/ai/product";
import { scoreFit, fitScoreSchema, type ScoreFitInput } from "@/lib/ai/score-fit";
import type { AiProvider } from "@/lib/ai/provider";
import { analyseFit } from "@/lib/analysis/fit";
import { kindNames } from "@/lib/find-buyers/business-kinds";
import { hoodie, northlane } from "../ai/helpers";

const scissors: ProductRecord = {
  ...hoodie, id: "scissors", name: "Surgical Scissors", category: "medical", description: "Stainless steel Mayo scissors.", fabric: null, certificate_path: "certificates/scissors.pdf",
};
const scrubs: ProductRecord = { ...hoodie, id: "scrubs", name: "Stretch Scrub Set", category: "uniform", description: "Four-way stretch scrubs for nurses.", fabric: "polyester" };
const company = (buyer_type: string | null, what_they_sell: string | null): ScoreFitInput["company"] => ({ ...northlane, buyer_type, what_they_sell });
const fit = (buyer_type: string | null, what_they_sell: string | null, products = [hoodie, scrubs, scissors]) => analyseFit({ company: company(buyer_type, what_they_sell), products });

describe("the score follows the guide", () => {
  test.each([
    ["an own brand of a product we make", "clothing brand", "Heavy hoodies and tracksuits under their own label.", 10],
    ["an own brand of clothing close to ours", "streetwear brand", "Graphic tees and cargo pants of their own design.", 9],
    ["a team supplier", "Team and club supplier", "Match shirts, training tops and tracksuits for grassroots clubs.", 7],
    ["a print shop with hoodies", "print shop", "Screen printing and embroidery on hoodies and tees.", 8],
    ["a boutique", "boutique", "Dresses, denim and hoodies from small labels.", 6],
    ["a website that says little", null, "Hello and welcome.", 4],
    ["a reseller of big brands", "outlet", "Big brands for less: Nike, Adidas and Puma hoodies.", 3],
    ["a chain", "big chain", "More than 1,900 stores in 62 countries.", 2],
    ["a factory", "clothing manufacturer", "OEM hoodies and tracksuits with low MOQ.", 2],
    ["a marketplace", "Marketplace", "Many different sellers sell handmade clothing.", 1],
    ["a dry cleaner", "dry cleaner", "Dry cleaning and alterations.", 1],
  ])("%s", (_, buyerType, sells, score) => {
    expect(fit(buyerType, sells).fit_score).toBe(score);
  });

  test("a brand whose hoodies are sewn by a partner factory is a brand, not a factory", () => {
    expect(fit("clothing brand", "Hoodies sewn by a partner factory in Sialkot.").fit_score).toBe(10);
  });

  test("an own brand of something we do not make is unclear", () => {
    expect(fit("candle brand", "Soy candles under their own name.", [hoodie]).fit_score).toBe(5);
  });

  test("every name of a business kind gets a score in the right band", () => {
    const band = (score: number) => (score >= 9 ? "high" : score >= 7 ? "good" : score >= 4 ? "unclear" : "low");
    const expected: Record<string, string> = {
      own_brand: "high", team_or_club_supplier: "good", print_or_promo: "good", uniform_or_workwear: "good", shop: "unclear", distributor: "unclear",
      medical_supplier: "unclear", unclear: "unclear", manufacturer_competitor: "low", marketplace: "low", directory_or_article: "low", big_chain: "low",
      service_only: "low", not_a_business: "low",
    };
    for (const [kind, name] of Object.entries(kindNames)) expect(band(fit(name, "Hoodies.").fit_score), kind).toBe(expected[kind]);
  });
});

describe("the best product", () => {
  test("is the one whose words match what they sell", () => {
    expect(fit("medical supplier", "Surgical instruments and scissors for clinics.").best_product_id).toBe("scissors");
    expect(fit("uniform shop", "Scrubs and lab coats for nurses.").best_product_id).toBe("scrubs");
    expect(fit("clothing brand", "Heavy hoodies.").best_product_id).toBe(hoodie.id);
  });

  test("is the first one when nothing matches", () => {
    expect(fit("shop", "Candles and soap.", [scrubs, hoodie]).best_product_id).toBe("scrubs");
    expect(fit(null, null, [scissors, hoodie]).best_product_id).toBe("scissors");
  });
});

describe("the reason", () => {
  test("names what was seen on the website, in one line", () => {
    const score = fit("clothing brand", "Heavy hoodies and\ntracksuits under their \"own\" label.");
    expect(score.fit_reason).toBe(`They sell their own brand of goods like our Heavy Hoodie: "Heavy hoodies and tracksuits under their 'own' label".`);
    expect(fitScoreSchema.safeParse(score).success).toBe(true);
  });

  test("says so when the website says nothing, and never invents", () => {
    expect(fit(null, null)).toMatchObject({ fit_score: 4, fit_reason: "The website does not say what they sell." });
    expect(fit("boutique", null).fit_reason).toContain('"boutique"');
  });

  test("stays short when the website text is long", () => {
    const score = fit("clothing brand", `Hoodies ${"and more hoodies ".repeat(200)}`);
    expect(fitScoreSchema.safeParse(score).success).toBe(true);
    expect(score.fit_reason.length).toBeLessThanOrEqual(400);
  });
});

test("scoreFit accepts the answer of the rules", async () => {
  const rules: AiProvider = { complete: async ({ input }) => analyseFit(input as ScoreFitInput) };
  const hidden = { ...hoodie, id: "hidden", is_active: false };
  const score = await scoreFit({ company: company("medical supplier", "Surgical scissors and forceps."), products: [hidden, hoodie, scissors] }, rules);
  expect(score).toMatchObject({ best_product_id: "scissors", fit_score: 6 });
});
