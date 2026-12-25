import { z } from "zod";
import { AiError } from "./errors";
import { findEmail, findName, findPhone, findSocial, isContactLink, type CompanyPage, type Evidence } from "./evidence";
import type { AiProvider } from "./provider";
import { runTask } from "./run";

export const MAX_PAGES = 5;
const PAGE_START = 15_000;
const PAGE_END = 5_000;
// All pages together, so that reading one company stays quick and cheap.
export const ALL_PAGES_CHARS = 30_000;

const contactSchema = z.object({
  full_name: z.string().nullable(),
  role: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  social_url: z.string().nullable(),
  source_url: z.string(),
});

export const companyFactsSchema = z.object({
  company_name: z.string().trim().min(1).max(200),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable()
    .describe("Two-letter ISO country code, or null when the pages do not say"),
  city: z.string().nullable(),
  buyer_type: z.string().nullable(),
  what_they_sell: z.string().nullable(),
  contacts: z.array(contactSchema),
});

export type CompanyFacts = z.infer<typeof companyFactsSchema>;
export type CompanyContact = CompanyFacts["contacts"][number];

export interface ReadCompanyInput {
  pages: CompanyPage[];
  /** The plain domain, for example brand.example. The page addresses are used as well. */
  companyDomain?: string;
}

const instructions = `You read the website of one company and fill in a form about it.
- Use only what the pages say. Write null when they do not say it. Never guess.
- company_name: the name used on the site. If there is none, the website address without its ending.
- country: the country the company is in, only when an address or a clear statement shows it.
- buyer_type: a few words, such as "clothing brand", "boutique", "motorbike shop", "medical supplier".
- what_they_sell: one short sentence with concrete details from the pages.
- contacts: business contacts only. No home addresses and no private accounts.
- Copy each email, phone and social link exactly as written. Never build or repair one, for example from "name at shop dot com".
- source_url: the address of the page where you saw the contact.`;

export async function readCompany(input: ReadCompanyInput, provider?: AiProvider): Promise<CompanyFacts> {
  if (input.pages.length < 1 || input.pages.length > MAX_PAGES) {
    throw new AiError("invalid_input", `readCompany needs 1 to ${MAX_PAGES} pages`, { task: "readCompany" });
  }
  const room = Math.min(PAGE_START + PAGE_END, Math.floor(ALL_PAGES_CHARS / input.pages.length));
  const pages = input.pages.map((page) => ({ ...page, text: shorten(page.text, room) }));
  return runTask({
    task: "readCompany",
    model: "small",
    instructions,
    untrusted: {
      pages: pages.map(({ url, text, links }) => ({
        url,
        text,
        contact_links: (links ?? []).filter(isContactLink),
      })),
    },
    input: { ...input, pages },
    schema: companyFactsSchema,
    provider,
    check: (facts) => ({
      ok: true,
      value: { ...facts, contacts: keepProvenContacts(facts.contacts, pages, input.companyDomain) },
    }),
  });
}

/** Keeps the start of a page and its footer, where contact details usually are. */
function shorten(text: string, room: number): string {
  if (text.length <= room) return text;
  const end = Math.floor((room * PAGE_END) / (PAGE_START + PAGE_END));
  return `${text.slice(0, room - end)}\n\n${text.slice(-end)}`;
}

function keepProvenContacts(contacts: CompanyContact[], pages: CompanyPage[], companyDomain?: string): CompanyContact[] {
  const kept = new Map<string, CompanyContact>();
  for (const contact of contacts) {
    const email = contact.email ? findEmail(contact.email, pages, companyDomain) : null;
    const phone = contact.phone ? findPhone(contact.phone, pages) : null;
    const social = contact.social_url ? findSocial(contact.social_url, pages) : null;
    const name = contact.full_name ? findName(contact.full_name, pages) : null;
    const proof = [email, phone, social, name].filter((item): item is Evidence => item !== null);
    if (proof.length === 0) continue;

    const key = email?.value ?? JSON.stringify([name?.value, phone?.value, social?.value]);
    if (kept.has(key)) continue;
    kept.set(key, {
      full_name: name?.value ?? null,
      role: contact.role?.trim() || null,
      email: email?.value ?? null,
      phone: phone?.value ?? null,
      social_url: social?.value ?? null,
      source_url: proof[0].sourceUrl,
    });
  }
  return [...kept.values()];
}
