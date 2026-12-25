import { z } from "zod";
import { isRealDate } from "@/lib/quote/dates";
import { toCents } from "@/lib/quote/money";
import { maxPhotoBytes, maxPhotos } from "./photo-rules";

const maxQuantity = 1_000_000;
const maxPriceCents = 100_000_000;

const quantity = z
  .string()
  .trim()
  .regex(/^\d{1,7}$/, "The quantity must be a whole number, 1 or more.")
  .transform(Number)
  .refine((value) => value >= 1, "The quantity must be a whole number, 1 or more.")
  .refine((value) => value <= maxQuantity, "The quantity can be 1,000,000 at most.");

const price = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter the price for one piece, like 18 or 18.50.")
  .refine((value) => !/^\d{1,10}(\.\d{1,2})?$/.test(value) || toCents(value) > 0, "Enter the real price. It cannot be 0.")
  .refine((value) => !/^\d{1,10}(\.\d{1,2})?$/.test(value) || toCents(value) <= maxPriceCents, "This price is too high.");

const optionalText = (max: number, message: string) =>
  z.string().trim().max(max, message).transform((value) => value.replace(/\r\n?/g, "\n") || null);

const optionalDate = (message: string) =>
  z.string().trim().refine((value) => value === "" || isRealDate(value), message).transform((value) => value || null);

const requiredText = (missing: string) => z.string().trim().min(1, missing).max(100, "Use 100 letters or fewer.");

export const orderRef = z.object({ id: z.uuid(), version: z.number().int().positive() });
export const orderId = z.uuid();

export const newQuoteForm = z.object({
  company: z.uuid("Choose a lead."),
  product: z.uuid("Choose a product."),
  quantity,
});

export const changeQuoteForm = z.object({ product: z.uuid("Choose a product."), quantity });

export const confirmQuoteForm = z.object({
  price,
  currency: z.string().regex(/^[A-Z]{3}$/),
  delivery: z.string().trim().refine(isRealDate, "Choose a delivery date."),
  terms: optionalText(500, "Keep the payment terms to 500 letters or fewer."),
  validUntil: optionalDate("Choose a real last valid day."),
});

export const sampleForm = z.object({
  courier: requiredText("Enter the courier for the sample."),
  tracking: optionalText(100, "Use 100 letters or fewer."),
  due: optionalDate("Choose a real date."),
});

export const shippingForm = z.object({
  courier: requiredText("Enter the courier."),
  tracking: requiredText("Enter the tracking number."),
});

export const photoFile = z.object({
  type: z.enum(["image/jpeg", "image/png", "image/webp"], "Pick a JPG, PNG or WebP photo."),
  size: z.number().int().min(1, "This photo is empty.").max(maxPhotoBytes, "Pick a photo of 10 MB or less."),
});
export const photoPaths = z.array(z.string().max(200)).min(1).max(maxPhotos);

export const readForm = <T extends z.ZodType>(schema: T, form: FormData) => schema.safeParse(Object.fromEntries(form));
export const firstProblem = (error: z.ZodError) => error.issues[0]?.message ?? "Check what you entered.";
