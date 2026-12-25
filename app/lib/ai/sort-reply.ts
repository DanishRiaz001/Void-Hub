import { z } from "zod";
import type { AiProvider } from "./provider";
import { runTask } from "./run";
import { asksToStop, splitReply } from "./stop-words";

export const REPLY_LABELS = ["interested", "question", "later", "not_interested", "stop", "auto_reply"] as const;
export const REPLY_ASKS = ["price", "sample", "catalogue", "call", "other"] as const;

export const sortedReplySchema = z.object({
  summary: z.string().trim().min(1).max(400).regex(/^[^\n]+$/),
  label: z.enum(REPLY_LABELS),
  asks_for: z.enum(REPLY_ASKS),
});

export type SortedReply = z.infer<typeof sortedReplySchema>;
export type ReplyLabel = SortedReply["label"];

export interface SortReplyInput {
  text: string;
  subject?: string;
  /** Our earlier message as sent, footer included, so that its stop line is not read as the buyer's words. */
  ourEarlierText?: string;
}

const instructions = `You sort one reply to a business email.
label:
- interested: wants to go on, asks for a sample, a catalogue, a price or a call.
- question: asks something without clear interest yet.
- later: asks us to come back at another time.
- not_interested: says no, without asking us to stop writing.
- stop: asks us not to write again, in any words and any language. When in doubt between not_interested and stop, choose stop.
- auto_reply: written by a machine, such as an out-of-office message.
Judge only new_text. earlier_text is older mail, often our own, and our stop line in it means nothing.
summary: one plain sentence.
asks_for: price, sample, catalogue or call; other when none of these fits.`;

export async function sortReply(input: SortReplyInput, provider?: AiProvider): Promise<SortedReply> {
  const { newText, earlierText } = splitReply(input.text, input.ourEarlierText);
  if (asksToStop(newText) || subjectAsksToStop(input.subject)) {
    return { label: "stop", summary: "The buyer used words that ask us to stop writing.", asks_for: "other" };
  }
  return runTask({
    task: "sortReply",
    model: "small",
    instructions,
    untrusted: { subject: input.subject ?? null, new_text: newText, earlier_text: earlierText },
    input: { ...input, text: newText },
    schema: sortedReplySchema,
    provider,
    check: (value) => ({ ok: true, value }),
  });
}

function subjectAsksToStop(subject = ""): boolean {
  return /^\s*(?:re:\s*)*(?:please\s+)?(?:stop|unsubscribe|remove(?: me)?|opt[\s-]?out)\b[\s.!]*(?:please|me)?[\s.!]*$/i.test(subject);
}
