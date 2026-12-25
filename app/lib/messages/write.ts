import "server-only";
import { AiError, draftAnswer, writeMessage, type ProductRecord } from "@/lib/ai";
import { guidanceFrom } from "@/lib/drafts/check-draft";
import { loadProduct } from "@/lib/mail/records";
import { checkOf } from "./check";
import { getConversation, type Desk, type MessageRow } from "./load";
import type { Words } from "./words";

export type Written = { words: Words; productId: string } | { problem: string };

export function aiProblem(error: unknown): string {
  const code = error instanceof AiError ? error.code : null;
  if (code === "missing_setting" || code === "fakes_refused") return "AI is not connected yet. You can still write the words yourself.";
  if (code === "not_allowed") return "AI may not write this. The product is hidden or needs its certificate, or the buyer asked us to stop.";
  if (code === "invalid_output") return "AI could not write a version that keeps to the true facts. Try again, or write it yourself.";
  return "AI is not working right now. Wait a minute and try again.";
}

type Contact = MessageRow["contact"];

async function writeWith(
  desk: Desk,
  productId: string | null,
  write: (product: ProductRecord, senderName: string) => Promise<Words>,
): Promise<Written> {
  const senderName = desk.workspace.sender_name?.trim();
  if (!senderName) return { problem: "Add the sender name in Settings first. AI signs the message with it." };
  const product = await loadProduct(desk.supabase, desk.workspace.id, productId);
  if (!product) return { problem: "Choose a product for this lead first. AI may only write about a real product." };
  try {
    const { subject, body } = await write(product, senderName);
    return { words: { subject, body }, productId: product.id };
  } catch (error) {
    if (!(error instanceof AiError)) console.error("AI could not write.", error instanceof Error ? error.name : "");
    return { problem: aiProblem(error) };
  }
}

export async function writeAnswerWords(desk: Desk, contact: Contact, productId: string | null): Promise<Written> {
  const turns = (await getConversation(desk, contact.id)).filter(({ label }) => label !== "auto_reply");
  const conversation = turns
    .slice(0, turns.findLastIndex(({ from }) => from === "buyer") + 1)
    .slice(-10)
    .map(({ from, text }) => ({ from, text }));
  if (conversation.length === 0) return { problem: "There is no reply to answer." };
  return writeWith(desk, productId ?? contact.company.offer_product_id, (product, senderName) =>
    draftAnswer({ conversation, product, senderName, companyName: contact.company.name, contactName: contact.full_name }),
  );
}

export async function rewriteWords(desk: Desk, message: MessageRow): Promise<Written> {
  const { contact, step, product_id } = message;
  if (message.kind === "reply") return writeAnswerWords(desk, contact, product_id);
  const { name, country, city, buyer_type, what_they_sell, offer_product_id } = contact.company;
  if (!what_they_sell?.trim()) {
    return { problem: "We have no facts from this buyer's website, and AI may not invent any. Please write this one yourself." };
  }
  const check = checkOf(message);
  return writeWith(desk, product_id ?? offer_product_id, (product, senderName) =>
    writeMessage({
      guidance: check?.state === "done" ? guidanceFrom(check.tips) : [],
      company: { company_name: name, country, city, buyer_type, what_they_sell },
      contactName: contact.full_name,
      product,
      step,
      senderName,
    }),
  );
}

