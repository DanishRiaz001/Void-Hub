import { z } from "zod";
import { AiError } from "./errors";
import { canBeOffered, type ProductRecord } from "./product";
import type { AiProvider } from "./provider";
import type { CompanyFacts } from "./read-company";
import { runTask } from "./run";

export const fitScoreSchema = z.object({
  fit_reason: z.string().trim().min(1).max(400).regex(/^[^\n]+$/),
  fit_score: z.int().min(1).max(10),
  best_product_id: z.string(),
});

export type FitScore = z.infer<typeof fitScoreSchema>;

export interface ScoreFitInput {
  company: Omit<CompanyFacts, "contacts">;
  products: ProductRecord[];
}

const instructions = `You decide how well a company fits as a buyer for a manufacturer in Pakistan.
Guide for fit_score, a whole number from 1 to 10:
- 9 to 10: sells its own brand of a product we make.
- 7 to 8: is likely to need custom clothing.
- 4 to 6: unclear.
- 1 to 3: only resells big brands, is too large, or is a competitor.
fit_reason: one plain sentence that names something seen on the website.
best_product_id: the id of the product in our record that fits best, copied exactly.`;

export async function scoreFit(input: ScoreFitInput, provider?: AiProvider): Promise<FitScore> {
  const products = input.products.filter(canBeOffered);
  if (products.length === 0) {
    throw new AiError("invalid_input", "scoreFit needs at least one active product that may be offered", { task: "scoreFit" });
  }
  const { company_name, country, city, buyer_type, what_they_sell } = input.company;
  return runTask({
    task: "scoreFit",
    model: "small",
    instructions,
    record: {
      products: products.map(({ id, name, category, description, fabric }) => ({ id, name, category, description, fabric })),
    },
    untrusted: { company: { company_name, country, city, buyer_type, what_they_sell } },
    input: { ...input, products },
    schema: fitScoreSchema,
    provider,
    check: (score) =>
      products.some((product) => product.id === score.best_product_id)
        ? { ok: true, value: score }
        : { ok: false, problems: ["best_product_id is not one of the products in our record"] },
  });
}
