import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AiError, draftAnswer, type ConversationMessage } from "@/lib/ai";
import { splitReply } from "@/lib/ai/stop-words";
import { createAdminClient } from "@/lib/supabase/admin";
import { ourWords, withoutStopLinks } from "./our-words";
import { isSuppressed, loadContact, loadProduct, loadSent, must, note, realReply, replySubject, type MailOptions } from "./records";

const retryForMs = 2 * 60 * 60 * 1000;

/** The answer to a reply always has the same id, so two readers can never write two answers. */
export function answerIdFor(replyId: string): string {
  const hex = createHash("sha256").update(`answer:${replyId}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

type Reply = { id: string; contact_id: string; body: string; received_at: string };

/** Drafts answers to interested buyers and questions. A failed draft is tried again for two hours. */
export async function draftAnswers(
  workspaceId: string,
  options: MailOptions & { subjects?: Map<string, string> } = {},
): Promise<{ created: number; failed: number }> {
  const now = (options.now ?? (() => new Date()))();
  const subjects = options.subjects ?? new Map<string, string>();
  const db = createAdminClient();
  const result = { created: 0, failed: 0 };
  const open = () =>
    db.from("replies").select("id, contact_id, body, received_at").eq("workspace_id", workspaceId)
      .in("label", ["interested", "question"]).is("handled_at", null).order("received_at", { ascending: false });
  const recent = must(await open().gt("received_at", new Date(now.getTime() - retryForMs).toISOString()), "load the replies") as Reply[];
  const fresh = subjects.size ? (must(await open().in("id", [...subjects.keys()]), "load the replies") as Reply[]) : [];
  // The newest first: one answer covers the older replies of the same buyer.
  const waiting = [...new Map([...recent, ...fresh].map((reply) => [reply.id, reply])).values()]
    .sort((a, b) => Date.parse(b.received_at) - Date.parse(a.received_at));
  if (!waiting.length) return result;

  const workspace = must(await db.from("workspaces").select("sender_name").eq("id", workspaceId).single(), "load the workspace");
  if (!workspace.sender_name) return result;
  for (const reply of waiting) {
    try {
      if (await createAnswer(db, workspaceId, workspace.sender_name, reply, subjects.get(reply.id), options)) result.created += 1;
    } catch (error) {
      result.failed += 1;
      if (error instanceof AiError && ["provider_failed", "missing_setting"].includes(error.code)) break;
    }
  }
  return result;
}

async function createAnswer(
  db: SupabaseClient, workspaceId: string, senderName: string, reply: Reply, subject: string | undefined, options: MailOptions,
): Promise<boolean> {
  const id = answerIdFor(reply.id);
  const answers = await db.from("messages").select("id").eq("workspace_id", workspaceId).eq("contact_id", reply.contact_id)
    .eq("kind", "reply").gte("created_at", reply.received_at).limit(1);
  if (must(answers, "look for an answer").length) return false;
  const contact = await loadContact(db, workspaceId, reply.contact_id);
  if (!contact || contact.company.status === "stopped") return false;
  if (contact.email && (await isSuppressed(db, workspaceId, contact.email))) return false;
  const sent = await loadSent(db, workspaceId, contact.id);
  const productId = sent.findLast(({ product_id }) => product_id)?.product_id ?? contact.company.offer_product_id;
  const product = await loadProduct(db, workspaceId, productId);
  if (!product) return false;

  const replies = must(
    await db.from("replies").select("id, contact_id, body, received_at").eq("workspace_id", workspaceId).eq("contact_id", contact.id)
      .or(realReply).neq("id", reply.id).lte("received_at", reply.received_at),
    "load the conversation",
  ) as Reply[];
  const ours = await ourWords(db, workspaceId, sent);
  const buyerWords = (body: string) => splitReply(withoutStopLinks(body), ours).newText || withoutStopLinks(body);
  const until = Date.parse(reply.received_at);
  const conversation: ConversationMessage[] = [
    ...sent.map(({ sent_at, body }) => ({ at: Date.parse(sent_at), from: "us" as const, text: body })),
    ...replies.map(({ received_at, body }) => ({ at: Date.parse(received_at), from: "buyer" as const, text: buyerWords(body) })),
  ]
    .filter(({ at }) => at <= until)
    .sort((a, b) => a.at - b.at)
    .slice(-10)
    .map(({ from, text }) => ({ from, text }));
  conversation.push({ from: "buyer", text: buyerWords(reply.body) });

  const draft = await draftAnswer(
    { conversation, product, senderName, companyName: contact.company.name, contactName: contact.full_name },
    options.ai,
  );
  const saved = await db.from("messages").insert({
    id, workspace_id: workspaceId, contact_id: contact.id, product_id: product.id, kind: "reply",
    subject: replySubject(subject || sent.at(-1)?.subject || draft.subject), body: draft.body,
  }).select("id").single();
  if (saved.error?.code === "23505") return false;
  must(saved, "save an answer");
  await note(workspaceId, contact.company.id, "An answer is ready to check");
  return true;
}
