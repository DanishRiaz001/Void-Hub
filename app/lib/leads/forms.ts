import { z } from "zod";
import { cleanEmail, companyDomain, socialAddress } from "@/lib/csv/clean";
import { countryName, isCountry } from "./countries";

export type Values = Record<string, string>;
export type LeadFormState = {
  values?: Values;
  errors?: Values;
  error?: string;
  existing?: { href: string; name: string };
};

const line = (max: number, tooLong = "This is too long.") =>
  z.string().default("").transform((text) => text.replace(/\s+/g, " ").trim()).pipe(z.string().max(max, tooLong));
const orNull = (text: string) => text || null;
const needed = (max: number, message: string) => line(max).pipe(z.string().min(1, message));

const contactShape = z.object({
  full_name: line(120).transform(orNull),
  role: line(120).transform(orNull),
  email: line(254).transform((text, context) => {
    if (!text) return null;
    const email = cleanEmail(text);
    if (!email) context.addIssue({ code: "custom", message: "Check the email address." });
    return email;
  }),
  phone: line(40).transform((text, context) => {
    if (!text) return null;
    if (!/^[+\d][\d\s().\-/]*$/.test(text) || text.replace(/\D/g, "").length < 6) {
      context.addIssue({ code: "custom", message: "Use numbers only, like +1 555 0142." });
    }
    return text;
  }),
  social_url: line(300).transform((text, context) => {
    if (!text) return null;
    const address = socialAddress(text, true);
    if (!address) context.addIssue({ code: "custom", message: "Paste the full link, or an Instagram name like @shop." });
    return address;
  }),
  source_url: needed(500, "Write where you found them."),
});

const companyShape = z.object({
  name: needed(200, "Enter the company name."),
  website: line(300),
  country: z.string().default("").refine((code) => !code || isCountry(code), "Choose a country from the list.").transform(orNull),
  city: line(120).transform(orNull),
  buyer_type: line(120).transform(orNull),
});

const ownWebsite = "Enter the company's own website, like northline.com. Social pages go in the social link.";

const withDomain = <T extends { website: string; email?: string | null }>(
  { website, ...lead }: T,
  context: z.core.$RefinementCtx,
) => {
  const domain = companyDomain(website, lead.email ?? null);
  if (!domain) {
    context.addIssue({ code: "custom", path: ["website"], message: ownWebsite });
    return z.NEVER;
  }
  return { ...lead, domain };
};

export const newLeadForm = companyShape.extend(contactShape.shape).transform(withDomain);
export const contactForm = contactShape;
export const companyForm = companyShape
  .extend({ notes: z.string().default("").transform((text) => text.trim()).pipe(z.string().max(5000, "This is too long.")).transform(orNull) })
  .transform(withDomain);
export const permissionForm = z.object({
  agreed: z.literal("on", { error: "Tick the box to confirm." }),
  permission_note: needed(500, "Write how they gave permission."),
});

export type ContactDetails = z.output<typeof contactForm>;
export type CompanyDetails = z.output<typeof companyForm>;

export function readForm<T extends z.ZodType>(shape: T, form: FormData) {
  const values: Values = {};
  for (const [key, value] of form) if (typeof value === "string" && !key.startsWith("$")) values[key] = value;
  const read = shape.safeParse(values);
  if (read.success) return { data: read.data };
  const errors: Values = {};
  for (const { path, message } of read.error.issues) errors[String(path[0])] ??= message;
  return { state: { values, errors } satisfies LeadFormState };
}

export type HistoryEntry = { action: string; detail: string };

const contactLabels = { full_name: "Name", role: "Role", email: "Email", phone: "Phone", social_url: "Social link", source_url: "Where found" };
const companyLabels = { name: "Company name", domain: "Website", country: "Country", city: "City", buyer_type: "Buyer type", notes: "Notes" };

function changes<T extends Record<string, string | null>>(labels: Partial<Record<keyof T, string>>, before: T, after: T, who = ""): HistoryEntry[] {
  const show = (key: keyof T, value: string | null) => (key === "country" && value ? countryName(value) : (value ?? "empty"));
  return (Object.keys(labels) as (keyof T)[])
    .filter((key) => before[key] !== after[key])
    .map((key) => ({
      action: `${labels[key]} changed`,
      detail: `${who}From ${show(key, before[key])} to ${show(key, after[key])}`,
    }));
}

export function contactChanges(before: ContactDetails, after: ContactDetails): HistoryEntry[] {
  return changes(contactLabels, before, after, after.full_name ? `${after.full_name}. ` : "");
}

export const companyChanges = (before: CompanyDetails, after: CompanyDetails) => changes(companyLabels, before, after);
