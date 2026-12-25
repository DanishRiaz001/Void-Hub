import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AiError, sortReply, type AiProvider, type ReplyLabel, type SortedReply } from "@/lib/ai";
import { createAdminClient } from "@/lib/supabase/admin";
import { draftAnswers } from "./answers";
import { saysAddressIsBad } from "./delivery-status";
import { getMailbox } from "./mailbox";
import { ourWords, withoutStopLinks } from "./our-words";
import { cleanAddress } from "./recipient";
import { loadContact, loadSent, must, mustOrNull, note, type Contact, type MailOptions } from "./records";
import type { Inbox, IncomingEmail, MailRef } from "./types";

const day = 24 * 60 * 60 * 1000;
const lookBackMs = 7 * day;
const sortAgainForMs = day;
const sortAgainLimit = 10;
const longestBody = 50_000;

export type InboxResult = {
  saved: number;
  unsorted: number;
  sortedLater: number;
  bounced: number;
  ignored: number;
  answersDrafted: number;
  failed: number;
};

const labelWords: Record<ReplyLabel, string> = {
  interested: "Interested",
  question: "Question",
  later: "Later",
  not_interested: "Not interested",
  stop: "Asked to stop",
  auto_reply: "Automatic reply",
};

type Sorted = Pick<SortedReply, "label" | "summary">;
type Sorter = (contact: Contact, email: IncomingEmail) => Promise<Sorted | null>;

export async function readInbox(workspaceId: string, options: MailOptions & { since?: Date } = {}): Promise<InboxResult> {
  const now = (options.now ?? (() => new Date()))();
  const { inbox } = options.mailbox ?? getMailbox();
  const db = createAdminClient();
  const result: InboxResult = { saved: 0, unsorted: 0, sortedLater: 0, bounced: 0, ignored: 0, answersDrafted: 0, failed: 0 };
  const subjects = new Map<string, string>();
  const sorter = createSorter(db, workspaceId, options.ai);

  await sortAgain(db, workspaceId, inbox, sorter, subjects, now, result);

  const found = await inbox.list(options.since ?? new Date(now.getTime() - lookBackMs));
  const mail = [...new Map(found.map((ref) => [ref.id, ref])).values()];
  const { known, threads } = await whatWeKnow(db, workspaceId, mail);
  for (const ref of mail) {
    if (known.has(ref.id)) continue;
    try {
      const email = await inbox.read(ref.id);
      const contactId = !email || email.isOurs
        ? null
        : (threads.get(ref.threadId) ?? (email.isReport ? null : await contactByAddress(db, workspaceId, email.from)));
      const contact = contactId ? await loadContact(db, workspaceId, contactId) : null;
      if (!email || !contact) {
        result.ignored += 1;
        continue;
      }
      if (email.isReport) {
        if (await saveReport(db, workspaceId, contact, email, now)) result.bounced += 1;
        continue;
      }
      const sorted = await sorter(contact, email);
      const label = sorted?.label ?? null;
      if (label === "stop") await blockSender(db, workspaceId, contact, email.from);
      const id = await saveReply(db, workspaceId, contact, email, sorted, now, null);
      if (!id) continue;
      result.saved += 1;
      if (!label) result.unsorted += 1;
      if (label === "interested" || label === "question") subjects.set(id, email.subject);
      await note(workspaceId, contact.company.id, "Reply received", label ? labelWords[label] : "Not sorted yet");
    } catch {
      result.failed += 1;
    }
  }

  const answers = await draftAnswers(workspaceId, { ...options, subjects });
  result.answersDrafted = answers.created;
  result.failed += answers.failed;
  return result;
}

async function whatWeKnow(db: SupabaseClient, workspaceId: string, mail: MailRef[]) {
  const known = new Set<string>();
  const threads = new Map<string, string>();
  for (let from = 0; from < mail.length; from += 100) {
    const refs = mail.slice(from, from + 100);
    const ids = refs.map(({ id }) => id);
    const threadIds = [...new Set(refs.map(({ threadId }) => threadId))];
    const [replies, ours, sent] = await Promise.all([
      db.from("replies").select("provider_id").eq("workspace_id", workspaceId).in("provider_id", ids),
      db.from("messages").select("provider_id").eq("workspace_id", workspaceId).in("provider_id", ids),
      db.from("messages").select("thread_id, contact_id").eq("workspace_id", workspaceId).in("thread_id", threadIds).order("sent_at"),
    ]);
    for (const { provider_id } of [...must(replies, "check for known replies"), ...must(ours, "check for our own emails")]) known.add(provider_id);
    for (const { thread_id, contact_id } of must(sent, "match the conversations")) threads.set(thread_id, contact_id);
  }
  return { known, threads };
}

async function contactByAddress(db: SupabaseClient, workspaceId: string, from: string): Promise<string | null> {
  const address = cleanAddress(from);
  if (!address) return null;
  const contact = mustOrNull(
    await db.from("contacts").select("id").eq("workspace_id", workspaceId).eq("email", address).maybeSingle(),
    "match the sender",
  );
  return contact?.id ?? null;
}

function createSorter(db: SupabaseClient, workspaceId: string, ai?: AiProvider): Sorter {
  let provider = ai;
  return async (contact, email) => {
    const ourEarlierText = await ourWords(db, workspaceId, await loadSent(db, workspaceId, contact.id));
    try {
      const { label, summary } = await sortReply({ text: withoutStopLinks(email.text), subject: email.subject, ourEarlierText }, provider);
      return { label: email.isAutomatic && label !== "stop" ? "auto_reply" : label, summary };
    } catch (error) {
      // Do not wait for a broken AI again in this run. Clear stop words are still found without it.
      if (error instanceof AiError && error.code === "provider_failed") {
        provider = { complete: async () => { throw new AiError("provider_failed", "The AI is not available"); } };
      }
      return null;
    }
  };
}

/** Replies that were saved while the AI was not available. */
async function sortAgain(
  db: SupabaseClient, workspaceId: string, inbox: Inbox, sorter: Sorter, subjects: Map<string, string>, now: Date, result: InboxResult,
): Promise<void> {
  const waiting = must(
    await db.from("replies").select("id, contact_id, provider_id").eq("workspace_id", workspaceId).is("label", null).is("handled_at", null)
      .gt("received_at", new Date(now.getTime() - sortAgainForMs).toISOString()).order("received_at").limit(sortAgainLimit),
    "load the unsorted replies",
  );
  for (const { id, contact_id, provider_id } of waiting) {
    try {
      const email = await inbox.read(provider_id);
      const contact = email && (await loadContact(db, workspaceId, contact_id));
      const sorted = email && contact ? await sorter(contact, email) : null;
      if (!email || !contact || !sorted) continue;
      const { label, summary } = sorted;
      if (label === "stop") await blockSender(db, workspaceId, contact, email.from);
      const changed = must(await db.from("replies").update({ label, summary }).eq("id", id).is("label", null).select("id"), "save the label");
      if (!changed.length) continue;
      result.sortedLater += 1;
      if (label === "interested" || label === "question") subjects.set(id, email.subject);
      await note(workspaceId, contact.company.id, "Reply sorted", labelWords[label]);
    } catch {
      result.failed += 1;
    }
  }
}

// A colleague may ask to stop from another address in the same conversation. Both addresses are then blocked.
async function blockSender(db: SupabaseClient, workspaceId: string, contact: Contact, from: string): Promise<void> {
  const address = cleanAddress(from);
  if (!address || address === contact.email || address === cleanAddress(process.env.TEST_INBOX)) return;
  await block(db, workspaceId, address, "asked to stop");
}

async function block(db: SupabaseClient, workspaceId: string, email: string, reason: string): Promise<void> {
  const { error } = await db.from("suppressions").insert({ workspace_id: workspaceId, email, reason });
  if (error && error.code !== "23505") throw new Error(`Could not block an address (${error.code || "no answer"}).`);
}

async function saveReply(
  db: SupabaseClient, workspaceId: string, contact: Contact, email: IncomingEmail, sorted: Sorted | null, now: Date, handledAt: Date | null,
): Promise<string | null> {
  const saved = await db.from("replies").insert({
    workspace_id: workspaceId,
    contact_id: contact.id,
    provider_id: email.id,
    body: email.text.replaceAll("\0", "").slice(0, longestBody).trim() || "(This email has no text.)",
    label: sorted?.label ?? null,
    summary: sorted?.summary ?? null,
    handled_at: handledAt?.toISOString() ?? null,
    received_at: new Date(Math.min(email.receivedAt.getTime(), now.getTime())).toISOString(),
  }).select("id").single();
  if (saved.error?.code === "23505") return null;
  return must(saved, "save a reply").id;
}

// Saved as an automatic reply, already handled: it is counted once and does not look like an answer from the buyer.
async function saveReport(db: SupabaseClient, workspaceId: string, contact: Contact, email: IncomingEmail, now: Date): Promise<boolean> {
  const isBad = Boolean(contact.email && email.deliveryStatus && saysAddressIsBad(email.deliveryStatus, contact.email));
  if (isBad) await block(db, workspaceId, contact.email!, "bounced");
  const summary = isBad ? "The email came back: this address does not work." : "A mail server wrote this, not the buyer.";
  if (!(await saveReply(db, workspaceId, contact, email, { label: "auto_reply", summary }, now, now))) return false;
  await note(
    workspaceId,
    contact.company.id,
    isBad ? "Email returned: address blocked" : "Message from a mail server",
    isBad ? "The address does not work." : "The address was not blocked. Look in the mailbox to see what it says.",
  );
  return isBad;
}
