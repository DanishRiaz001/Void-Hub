import { z } from "zod";
import { DRAFT_INSTRUCTIONS, draftProblems, PLACEHOLDERS } from "./draft-rules";
import { AiError } from "./errors";
import { canBeOffered, productForPrompt, type ProductRecord } from "./product";
import type { AiProvider } from "./provider";
import type { CompanyFacts } from "./read-company";
import { runTask } from "./run";

export const messageDraftSchema = z.object({
  website_detail: z.string().trim().min(1).describe("Words copied exactly from what_they_sell that the body mentions"),
  subject: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1),
});

export type MessageDraft = z.infer<typeof messageDraftSchema>;

/** 1 is the first message, 2 is day 3, 3 is day 7, as in messages.step. */
export type MessageStep = 1 | 2 | 3;

export interface WriteMessageInput {
  company: Omit<CompanyFacts, "contacts">;
  contactName?: string | null;
  product: ProductRecord;
  step: MessageStep;
  senderName: string;
  /** What was weak in an earlier version. Only our own fixed sentences, never text from outside. */
  guidance?: string[];
}

const STEPS: Record<MessageStep, string> = {
  1: "This is the first message. Introduce us in a few words.",
  2: "This is a polite follow-up 3 days after the first message, which got no answer.",
  3: "This is the last polite follow-up, 7 days after the first message. Say that you will not write again unless they reply.",
};

export async function writeMessage(input: WriteMessageInput, provider?: AiProvider): Promise<MessageDraft> {
  const { product, senderName, contactName } = input;
  const { company_name, country, city, buyer_type, what_they_sell } = input.company;
  if (!canBeOffered(product)) {
    throw new AiError("not_allowed", "This product is hidden or still needs its certificate", { task: "writeMessage" });
  }
  if (!senderName.trim()) throw new AiError("invalid_input", "The sender name is missing", { task: "writeMessage" });
  if (!what_they_sell?.trim()) {
    throw new AiError("invalid_input", "There is no true detail from the website to mention", { task: "writeMessage" });
  }

  return runTask({
    task: "writeMessage",
    model: "writing",
    instructions: `You write one short business email from a clothing and equipment maker to a possible buyer.
${STEPS[input.step]}
Name one true detail from the company's website, and copy it into website_detail. Do not mention numbers from the website.
Offer only the product in our record. If unit_prices is null, the body must contain ${PLACEHOLDERS.price}.
${input.guidance?.length ? `An earlier version was weak. This time:\n- ${input.guidance.join("\n- ")}\n` : ""}
${DRAFT_INSTRUCTIONS}`,
    record: { product: productForPrompt(product), sender_name: senderName },
    untrusted: { company: { company_name, country, city, buyer_type, what_they_sell }, contact_name: contactName ?? null },
    input,
    schema: messageDraftSchema,
    provider,
    check: (draft) => {
      const problems = draftProblems(draft, { product, senderName, names: [company_name, contactName], needsPrice: true });
      if (!usesDetail(draft, what_they_sell)) {
        problems.push("website_detail must be copied from what_they_sell and mentioned in the body");
      }
      return problems.length ? { ok: false, problems } : { ok: true, value: draft };
    },
  });
}

function usesDetail(draft: MessageDraft, whatTheySell: string): boolean {
  const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
  const detail = plain(draft.website_detail).replace(/[.!]+$/, "");
  if (!detail || !plain(whatTheySell).includes(detail)) return false;
  const body = new Set(plain(draft.body).match(/\p{L}{4,}/gu) ?? []);
  const words = detail.match(/\p{L}{4,}/gu) ?? [];
  return words.length > 0 && words.filter((word) => body.has(word)).length >= Math.ceil(words.length / 2);
}
