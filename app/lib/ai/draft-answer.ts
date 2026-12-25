import { z } from "zod";
import { DRAFT_INSTRUCTIONS, draftProblems, PLACEHOLDERS } from "./draft-rules";
import { AiError } from "./errors";
import { canBeOffered, productForPrompt, type ProductRecord } from "./product";
import type { AiProvider } from "./provider";
import { runTask } from "./run";
import { asksToStop, splitReply } from "./stop-words";

export const answerDraftSchema = z.object({
  subject: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1),
});

export type AnswerDraft = z.infer<typeof answerDraftSchema>;

export interface ConversationMessage {
  from: "us" | "buyer";
  text: string;
}

export interface DraftAnswerInput {
  /** Oldest first. The last message must be from the buyer. */
  conversation: ConversationMessage[];
  product: ProductRecord;
  senderName: string;
  companyName?: string | null;
  contactName?: string | null;
}

const ASKS_PRICE = /\b(?:prices?|pricing|costs?|quot(?:e|es|ation)|how much|rates?)\b/i;

export async function draftAnswer(input: DraftAnswerInput, provider?: AiProvider): Promise<AnswerDraft> {
  const { product, senderName, companyName, contactName } = input;
  const last = input.conversation.at(-1);
  if (last?.from !== "buyer") {
    throw new AiError("invalid_input", "The last message must be from the buyer", { task: "draftAnswer" });
  }
  if (!senderName.trim()) throw new AiError("invalid_input", "The sender name is missing", { task: "draftAnswer" });
  if (!canBeOffered(product)) {
    throw new AiError("not_allowed", "This product is hidden or still needs its certificate", { task: "draftAnswer" });
  }
  const ourEarlierText = input.conversation.filter((message) => message.from === "us").map((message) => message.text).join("\n");
  const { newText } = splitReply(last.text, ourEarlierText);
  if (asksToStop(newText)) {
    throw new AiError("not_allowed", "The buyer asked us to stop, so no answer is written", { task: "draftAnswer" });
  }

  return runTask({
    task: "draftAnswer",
    model: "writing",
    instructions: `You draft our answer to a buyer's last email. A person checks it before it is sent.
Answer what the buyer asked, using only our record. If you cannot answer something from the record, say that you will check it.
If the buyer asks for a price and unit_prices is null, the body must contain ${PLACEHOLDERS.price}. Use it too when no price covers their quantity.
You may repeat a quantity that the buyer named. If it is below our minimum, say what the minimum is.

${DRAFT_INSTRUCTIONS}`,
    record: { product: productForPrompt(product), sender_name: senderName },
    untrusted: { company_name: companyName ?? null, contact_name: contactName ?? null, conversation: input.conversation },
    input,
    schema: answerDraftSchema,
    provider,
    check: (draft) => {
      const problems = draftProblems(draft, {
        product,
        senderName,
        names: [companyName, contactName],
        needsPrice: ASKS_PRICE.test(newText),
        buyerQuantities: (newText.match(/\d[\d,]*/g) ?? []).map((token) => Number(token.replaceAll(",", ""))),
      });
      return problems.length ? { ok: false, problems } : { ok: true, value: draft };
    },
  });
}
