import type { ProductRecord } from "@/lib/ai/product";

export const longestTyped = 60;

const needs = [
  {
    category: "medical",
    words: /\b(surgical|surgery|scissors?|forceps|scalpels?|needle holders?|retractors?|clamps?|ha?emostats?|dental|tweezers|orthopa?edic|veterinary|instruments?|curettes?|stethoscopes?|syringes?|medical (?!scrubs?|uniforms?|clothing|wear|coats?)\w+)\b/i,
    note: "Medical tools need a certificate.",
  },
  {
    category: "motorbike",
    words: /\b(motorbike|motorcycle|moto|racing|race)\b.*\b(suits?|jackets?|gloves?|boots?|armou?r|trousers|pants|leathers?)\b/i,
    note: "Motorbike wear needs a certificate.",
  },
] as const;

type Certified = Pick<ProductRecord, "category" | "certificate_path">;

export const certificateNeed = (typed: string) => needs.find(({ words }) => words.test(typed)) ?? null;

/** Safety rule 13. Looking for buyers is always fine. An offer needs a product of that kind with its certificate. */
export function offersFor<T extends Certified>(typed: string, offerable: T[]): T[] {
  const need = certificateNeed(typed);
  return need ? offerable.filter(({ category, certificate_path }) => category === need.category && certificate_path) : offerable;
}
