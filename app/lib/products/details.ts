import { z } from "zod";
import { centsToDecimal, toCents } from "@/lib/quote/money";

export const categories = {
  clothing: "Clothing",
  uniform: "Uniform",
  motorbike: "Motorbike",
  medical: "Medical",
} as const;
export type Category = keyof typeof categories;

export const currencies = ["USD", "EUR", "GBP", "CAD", "AUD", "CHF", "SEK", "NOK", "DKK", "AED", "PKR"] as const;

export const maxLevels = 20;

export const alwaysNeedsCertificate = (category: string) => category === "motorbike" || category === "medical";

export function certificateMissing(product: { category: string; certificate_needed: boolean; certificate_path: string | null }) {
  return (product.certificate_needed || alwaysNeedsCertificate(product.category)) && !product.certificate_path;
}

const line = (max: number) => z.string().trim().max(max, `Use ${max} letters or fewer.`);

const wholeNumber = (max: number, example: number) =>
  z.string().trim().transform((value, ctx) => {
    if (!value) return null;
    const number = /^\d{1,9}$/.test(value) ? Number(value) : 0;
    if (number > 0 && number <= max) return number;
    ctx.addIssue({
      code: "custom",
      message: number > max ? `Use ${max} or less.` : `Use a whole number above 0, like ${example}.`,
    });
    return z.NEVER;
  });

function readPrice(value: string): string | null {
  try {
    return centsToDecimal(toCents(value));
  } catch {
    return null;
  }
}

const priceHelp = "Write the price like 12 or 12.50.";

const levels = z
  .array(z.object({ quantity: z.string().trim(), price: z.string().trim() }))
  .max(100, "There are too many price levels.")
  .transform((rows, ctx) => {
    const seen = new Set<number>();
    const result: { min_quantity: number; unit_price: string }[] = [];
    const refuse = (index: number, field: "quantity" | "price", message: string) =>
      ctx.addIssue({ code: "custom", message, path: [index, field] });

    rows.forEach((row, index) => {
      if (!row.quantity && !row.price) return;
      const quantity = /^\d{1,7}$/.test(row.quantity) ? Number(row.quantity) : 0;
      const price = readPrice(row.price);
      if (!row.quantity) refuse(index, "quantity", "Enter the number of pieces.");
      else if (quantity === 0) refuse(index, "quantity", "Use a whole number above 0, like 50.");
      else if (seen.has(quantity)) refuse(index, "quantity", `There is already a price for ${quantity} pieces.`);
      if (!row.price) refuse(index, "price", "Enter the price.");
      else if (price === null) refuse(index, "price", priceHelp);
      else if (toCents(price) === 0) refuse(index, "price", "The price must be more than 0.");
      if (quantity > 0) seen.add(quantity);
      if (quantity > 0 && price) result.push({ min_quantity: quantity, unit_price: price });
    });
    if (result.length > maxLevels) ctx.addIssue({ code: "custom", message: `Use ${maxLevels} price levels or fewer.` });
    return result.sort((a, b) => a.min_quantity - b.min_quantity);
  });

const detailsSchema = z.object({
  name: line(120).min(1, "Enter a product name."),
  category: z.enum(Object.keys(categories) as [Category, ...Category[]], "Pick a category."),
  description: line(2000),
  fabric: line(200).transform((value) => value || null),
  sizes: line(300).transform((value) => [...new Set(value.split(",").map((size) => size.trim()).filter(Boolean))]),
  minimumOrder: wholeNumber(1_000_000, 50),
  samplePrice: z.string().trim().transform((value, ctx) => {
    if (!value) return null;
    const price = readPrice(value);
    if (price !== null) return price;
    ctx.addIssue({ code: "custom", message: priceHelp });
    return z.NEVER;
  }),
  currency: z.enum(currencies, "Pick a currency."),
  leadTimeDays: wholeNumber(1000, 30),
  certificateNeeded: z.boolean(),
  levels,
});

export type ProductForm = {
  name: string;
  category: string;
  description: string;
  fabric: string;
  sizes: string;
  minimumOrder: string;
  samplePrice: string;
  currency: string;
  leadTimeDays: string;
  certificateNeeded: boolean;
  levels: { quantity: string; price: string }[];
};
export type FieldErrors = Record<string, string>;

export type ProductDetails = {
  name: string;
  category: Category;
  description: string;
  fabric: string | null;
  sizes: string[];
  minimum_order: number | null;
  sample_price: string | null;
  currency: string;
  lead_time_days: number | null;
  certificate_needed: boolean;
};

export type ParsedProduct =
  | { ok: true; details: ProductDetails; levels: { min_quantity: number; unit_price: string }[] }
  | { ok: false; errors: FieldErrors };

export function parseProduct(form: unknown): ParsedProduct {
  const parsed = detailsSchema.safeParse(form);
  if (!parsed.success) {
    const errors: FieldErrors = {};
    for (const issue of parsed.error.issues) errors[issue.path.join(".")] ??= issue.message;
    return { ok: false, errors };
  }
  const { minimumOrder, samplePrice, leadTimeDays, certificateNeeded, levels, ...rest } = parsed.data;
  return {
    ok: true,
    levels,
    details: {
      ...rest,
      minimum_order: minimumOrder,
      sample_price: samplePrice,
      lead_time_days: leadTimeDays,
      certificate_needed: certificateNeeded || alwaysNeedsCertificate(rest.category),
    },
  };
}
