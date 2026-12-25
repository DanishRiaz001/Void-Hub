import type { AiProvider, AiRequest } from "@/lib/ai";
import type { ProductRecord } from "@/lib/ai";

export function scripted(...answers: unknown[]): AiProvider & { requests: AiRequest[] } {
  const requests: AiRequest[] = [];
  return {
    requests,
    async complete(request) {
      const answer = answers[Math.min(requests.length, answers.length - 1)];
      requests.push(request);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

export const hoodie: ProductRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Heavy Hoodie",
  category: "clothing",
  description: "Boxy hoodie, 400 gsm, with a double-lined hood.",
  fabric: "100% cotton fleece",
  sizes: ["S", "M", "L", "XL"],
  minimum_order: 50,
  sample_price: 45,
  currency: "USD",
  lead_time_days: 21,
  certificate_needed: false,
  certificate_path: null,
  is_active: true,
  price_tiers: [
    { min_quantity: 50, unit_price: 14.5 },
    { min_quantity: 200, unit_price: 12 },
  ],
};

export const hoodieWithoutNumbers: ProductRecord = {
  ...hoodie,
  id: "22222222-2222-4222-8222-222222222222",
  minimum_order: null,
  sample_price: null,
  lead_time_days: null,
  price_tiers: [],
};

export const northlane = {
  company_name: "Northlane Goods",
  country: "US",
  city: "Portland",
  buyer_type: "clothing brand",
  what_they_sell: "Heavy hoodies and tracksuits under their own label.",
};

export function letter(middle: string, question = "Shall I send you a sample?"): string {
  return `Hello Northlane Goods,

I saw on your website that you sell heavy hoodies and tracksuits under your own label. We make the same kind of clothing in Pakistan, and we can sew your label into every piece. ${middle} You can judge the fabric and the stitching before you decide on anything larger. ${question}

Kind regards,
Sam Carter`;
}
