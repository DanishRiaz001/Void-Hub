/** The enquiry form's fields and rules, shared by the browser and the server. */
import { z } from "zod";

export const NEEDS = ["Samples first", "A bulk price", "Both"] as const;
export const QUANTITIES = ["Under 100 pieces", "100 to 300 pieces", "300 to 1,000 pieces", "Over 1,000 pieces", "Not sure yet"] as const;
export const TIMINGS = ["Within 1 month", "In 1 to 3 months", "In 3 to 6 months", "Just exploring"] as const;
export const CUSTOMISE = ["Your labels and tags", "Print", "Embroidery", "Custom colours", "Names and numbers", "Custom packaging"] as const;
export const COUNTRIES = ["United States", "Canada", "United Kingdom", "Ireland", "Sweden", "Norway", "Denmark", "Finland", "Germany", "Netherlands", "Other"] as const;
export const BUYER_TYPES = ["Boutique or shop", "Streetwear or fashion brand", "Team, club or teamwear supplier", "Uniform or workwear buyer", "Medical distributor", "Other"] as const;

export const MAX_FILES = 5;
export const MAX_FILE_MB = 20;
export const FILE_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp", "application/postscript", "application/illustrator", "application/zip"];

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).optional().transform((v) => (v ? v : undefined));

export const EnquirySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("quote"),
    need: z.enum(NEEDS),
    lines: z.array(z.enum(["clothing", "teamwear", "hosiery", "moto", "medical"])).max(5).default([]),
    quantity: z.enum(QUANTITIES).optional(),
    styles: z.array(z.object({ slug: text(80), name: text(120) })).max(40).default([]),
    customise: z.array(z.enum(CUSTOMISE)).max(CUSTOMISE.length).default([]),
    timing: z.enum(TIMINGS).optional(),
    targetPrice: optionalText(60),
    notes: optionalText(4000),
    uploadId: z.uuid().optional(),
    files: z.array(z.object({ path: text(300), name: text(200), size: z.number().int().nonnegative() })).max(MAX_FILES).default([]),
    name: text(120).min(1, "Please add your name."),
    company: text(160).min(1, "Please add your brand or company."),
    email: z.email("Please add an email we can reply to.").max(200),
    phone: optionalText(40),
    country: z.enum(COUNTRIES, { error: "Please choose your country." }),
    buyerType: z.enum(BUYER_TYPES).optional(),
    website: optionalText(200),
    marketing: z.boolean().default(false),
    page: optionalText(200),
    turnstile: optionalText(4000),
    trap: z.string().max(200).optional(),
    startedAt: z.number().int().optional(),
  }),
  z.object({
    kind: z.literal("message"),
    name: text(120).min(1, "Please add your name."),
    email: z.email("Please add an email we can reply to.").max(200),
    message: text(4000).min(1, "Please write a message."),
    page: optionalText(200),
    turnstile: optionalText(4000),
    trap: z.string().max(200).optional(),
    startedAt: z.number().int().optional(),
  }),
]);

export type Enquiry = z.infer<typeof EnquirySchema>;

export type EnquiryResult =
  | { ok: true; saved: true; reference: string }
  | { ok: true; saved: false; reason: "test-mode" }
  | { ok: false; errors?: Record<string, string>; message: string };
