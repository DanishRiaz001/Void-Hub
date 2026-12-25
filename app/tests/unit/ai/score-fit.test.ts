import { describe, expect, test } from "vitest";
import { scoreFit } from "@/lib/ai";
import { fakeAiProvider } from "@/lib/ai/fake";
import { hoodie, northlane, scripted } from "./helpers";

const good = { fit_score: 9, fit_reason: "They sell hoodies under their own label.", best_product_id: hoodie.id };
const suit = { ...hoodie, id: "suit", name: "Race Suit", category: "motorbike" as const, certificate_needed: true };

test("the fake gives a valid score", async () => {
  const score = await scoreFit({ company: northlane, products: [hoodie] }, fakeAiProvider);
  expect(score).toMatchObject({ fit_score: 9, best_product_id: hoodie.id });
  expect(score.fit_reason).toContain("Heavy hoodies");
});

describe("refused answers", () => {
  test.each([
    ["score 0", { ...good, fit_score: 0 }],
    ["score 11", { ...good, fit_score: 11 }],
    ["score 7.5", { ...good, fit_score: 7.5 }],
    ["an unknown product", { ...good, best_product_id: "made-up" }],
    ["a hidden product", { ...good, best_product_id: "hidden" }],
    ["a product that still needs its certificate", { ...good, best_product_id: "suit" }],
    ["an empty reason", { ...good, fit_reason: " " }],
  ])("%s", async (_, answer) => {
    const products = [hoodie, { ...hoodie, id: "hidden", is_active: false }, suit];
    await expect(scoreFit({ company: northlane, products }, scripted(answer))).rejects.toMatchObject({ code: "invalid_output" });
  });
});

test("a product with its certificate may be chosen", async () => {
  const products = [{ ...suit, certificate_path: "certificates/suit.pdf" }];
  expect(await scoreFit({ company: northlane, products }, scripted({ ...good, best_product_id: "suit" }))).toMatchObject({ best_product_id: "suit" });
});

test("without a product to offer there is no AI call", async () => {
  const provider = scripted(good);
  await expect(scoreFit({ company: northlane, products: [suit] }, provider)).rejects.toMatchObject({ code: "invalid_input" });
  expect(provider.requests).toHaveLength(0);
});
