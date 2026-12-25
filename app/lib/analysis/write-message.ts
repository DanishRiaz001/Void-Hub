import { draftProblems, wordCount } from "@/lib/ai/draft-rules";
import type { MessageDraft, WriteMessageInput } from "@/lib/ai/write-message";
import { pickDetails, type Detail } from "./write-detail";
import { firstNameOf, greetingCompany } from "./write-name";
import { planFor, subjects, type Plan } from "./write-parts";

/** The same number for the same text every time, so a company always gets the same wording. */
function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (const char of text) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  return hash;
}

function greetings(contactName: string | null | undefined, companyName: string): string[] {
  const person = firstNameOf(contactName, companyName);
  const company = greetingCompany(companyName);
  const usable = /\p{L}/u.test(company) && company.length <= 60 && company.split(" ").length <= 6 && !/[?!"[\]{}\n]/.test(company);
  const team = /\b(?:team|crew)$/i.test(company) ? company : `${company} team`;
  return [person, usable ? team : null, "there"].filter((name): name is string => Boolean(name));
}

/** The same test as writeMessage's own check, so that a template never hands it a detail it refuses. */
function usesDetail(draft: MessageDraft, whatTheySell: string): boolean {
  const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
  const detail = plain(draft.website_detail).replace(/[.!]+$/, "");
  if (!detail || !plain(whatTheySell).includes(detail)) return false;
  const body = new Set(plain(draft.body).match(/\p{L}{4,}/gu) ?? []);
  const words = detail.match(/\p{L}{4,}/gu) ?? [];
  return words.length > 0 && words.filter((word) => body.has(word)).length >= Math.ceil(words.length / 2);
}

type Extras = { about: boolean; extra: boolean; filler: boolean };

const ALL_EXTRAS: Extras[] = [
  { about: true, extra: true, filler: false },
  { about: false, extra: true, filler: false },
  { about: true, extra: true, filler: true },
  { about: false, extra: true, filler: true },
  { about: true, extra: false, filler: false },
  { about: false, extra: false, filler: false },
  { about: true, extra: false, filler: true },
  { about: false, extra: false, filler: true },
];

const count = (extras: Extras) => Number(extras.about) + Number(extras.extra) + Number(extras.filler);

/** Our own fixed tips may ask for another wording, a shorter or longer text, or another detail. */
function readGuidance(guidance: string[]) {
  const asks = (pattern: RegExp) => guidance.some((tip) => pattern.test(tip));
  const extras = asks(/make it shorter/i)
    ? [...ALL_EXTRAS].sort((a, b) => count(a) - count(b))
    : asks(/a little longer/i)
      ? [...ALL_EXTRAS].sort((a, b) => Number(b.filler) - Number(a.filler))
      : ALL_EXTRAS;
  return {
    shift: guidance.length ? 1 : 0,
    fit: asks(/(?:suits|fits) what they sell/i),
    otherDetail: asks(/product line|one true thing/i),
    extras,
  };
}

function bodyOf(plan: Plan, extras: Extras, greeting: string, senderName: string, pick: (items: string[], part: string) => string): string {
  return [
    `Hello ${greeting},`,
    [pick(plan.opening, "opening"), pick(plan.make, "make"), extras.about ? plan.about : null].filter(Boolean).join(" "),
    [pick(plan.price, "price"), extras.extra ? pick(plan.extra, "extra") : null, extras.filler ? plan.filler : null, pick(plan.question, "question")]
      .filter(Boolean)
      .join(" "),
    `${pick(plan.signoff, "signoff")}\n${senderName.trim()}`,
  ].join("\n\n");
}

/**
 * Writes a message from fixed templates, with no AI: one true detail from the website, our product and its price
 * from the record, made in Pakistan with their own label, and one easy question. A missing price stays [YOUR PRICE].
 */
export function writeFromTemplate(input: WriteMessageInput): MessageDraft {
  const { company, contactName, product, step, senderName } = input;
  const whatTheySell = company.what_they_sell ?? "";
  const guidance = readGuidance(input.guidance ?? []);
  const picked = pickDetails(whatTheySell, company.company_name, product.name);
  const details: Detail[] = guidance.otherDetail && picked.length > 1 ? [...picked.slice(1), picked[0]] : picked;
  // Nothing clean to quote, such as "Shop All | New Arrivals". The check then refuses it: there is no true detail to mention.
  if (!details.length) details.push({ text: whatTheySell.trim() || "-", inBody: "", goods: false });
  const context = { product, senderName, names: [company.company_name, contactName], needsPrice: true };
  const key = company.company_name.trim().toLowerCase();
  // A follow-up stays in the same conversation, so every step gets the same subject.
  const titles = subjects(product);
  const subject = titles[(hashOf(`${key}|subject`) + guidance.shift) % titles.length];

  let fallback: MessageDraft | null = null;
  let passing: MessageDraft | null = null;
  for (const detail of details) {
    const plan = planFor(step, { detail, product, fit: guidance.fit });
    for (const greeting of greetings(contactName, company.company_name)) {
      for (let turn = 0; turn < 3; turn += 1) {
        const pick = (items: string[], part: string) => items[(hashOf(`${key}|${step}|${part}`) + guidance.shift + turn) % items.length];
        for (const extras of guidance.extras) {
          const draft = { website_detail: detail.text, subject, body: bodyOf(plan, extras, greeting, senderName, pick) };
          fallback ??= draft;
          if (draftProblems(draft, context).length || !usesDetail(draft, whatTheySell)) continue;
          const words = wordCount(draft.body);
          if (words >= 60 && words <= 100) return draft;
          passing ??= draft;
        }
      }
    }
  }
  return passing ?? fallback!;
}
