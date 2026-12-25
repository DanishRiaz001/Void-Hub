import { z } from "zod";
import { AiError } from "./errors";
import type { AiProvider } from "./provider";
import type { CompanyFacts } from "./read-company";
import { runTask } from "./run";
import type { MessageStep } from "./write-message";

const mark = z.enum(["yes", "partly", "no"]);
export type Mark = z.infer<typeof mark>;

export const messageMarksSchema = z.object({
  buyer_deals_in: z.string().max(300),
  use_for_our_product: z.string().max(300),
  buyer_would_use_it: mark,
  names_true_detail: mark,
  explains_fit: mark,
  easy_question: mark,
  clear_subject: mark,
  sounds_natural: mark,
  one_writer: mark,
});
export type MessageMarks = z.infer<typeof messageMarksSchema>;

export interface CheckMessageInput {
  subject: string;
  body: string;
  step: MessageStep;
  company: Pick<CompanyFacts, "company_name" | "buyer_type" | "what_they_sell">;
  product: { name: string; category: string; description: string };
  senderName: string;
}

const steps: Record<MessageStep, string> = {
  1: "It is the first message to this buyer.",
  2: "It is a polite follow-up, 3 days after a first message that got no answer.",
  3: "It is the last polite follow-up, 7 days after the first message.",
};

/** Only the AI's opinion, one mark for each point. The code turns the marks into a score in lib/drafts/score.ts. */
export async function checkMessage(input: CheckMessageInput, provider?: AiProvider): Promise<MessageMarks> {
  const { subject, body, step, company, product, senderName } = input;
  if (!subject.trim() || !body.trim()) throw new AiError("invalid_input", "There are no words to check", { task: "checkMessage" });
  return runTask({
    task: "checkMessage",
    model: "small",
    instructions: `You check a short business email before a person sends it to a possible buyer. The sender makes the product in our record. ${steps[step]}
Read email_subject and email_body. what_they_sell is the truth about the buyer.
First fill in two short notes:
- buyer_deals_in: the kind of goods in what_they_sell, in a few words.
- use_for_our_product: what this buyer would do with our product, in a few words. Write "nothing" when their goods are of another kind.
Then answer each point with yes, partly or no:
- buyer_would_use_it: yes when they sell or use goods of the same family, for example a shop with shirts could also sell jackets. no when our product has nothing to do with their goods, even if the email says it does.
- names_true_detail: yes when the email mentions something from what_they_sell. no when it only says things that fit any company, such as "your business" or "your products".
- explains_fit: yes when the email makes clear why our product suits what they sell. no when it only describes the product.
- easy_question: yes when it asks one thing that the buyer can answer in a few words. no when there is no question or it asks for a lot of work.
- clear_subject: yes when email_subject is short and says what the email is about. no when it is vague, loud or misleading.
- sounds_natural: yes when it is plain, calm and polite. no when it is pushy, boasts, or uses stiff old phrases.
- one_writer: yes when the whole email reads like one person wrote it. no when parts do not belong together.`,
    record: { product: { name: product.name, category: product.category, description: product.description }, sender_name: senderName },
    untrusted: {
      buyer: { company_name: company.company_name, buyer_type: company.buyer_type, what_they_sell: company.what_they_sell },
      email_subject: subject,
      email_body: body,
    },
    input,
    schema: messageMarksSchema,
    provider,
    check: (marks) => ({ ok: true, value: marks }),
  });
}
