import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buyerTimeZone, isWithinSendingHours, nextSendingTime } from "@/lib/sending-hours";
import { addFooter } from "@/lib/stop-link";
import { createAdminClient } from "@/lib/supabase/admin";
import { answerIdFor } from "./answers";
import { deliver, type Delivery } from "./deliver";
import { dropLateFollowUps } from "./follow-ups";
import { stopLinks } from "./links";
import { getMailbox } from "./mailbox";
import { chooseRecipient } from "./recipient";
import {
  hasRealReply, isSuppressed, loadContact, loadSent, must, mustOrNull, note, realReply, type Contact, type MailOptions, type SentMessage,
} from "./records";
import { MailRefusedError, type Mailbox, type SentEmail } from "./types";

const stuckAfterMs = 15 * 60_000;
const marginMs = 60_000;
const clockDriftMs = 5 * 60_000;

export type SendResult =
  | { outcome: "nothing" | "off" }
  | { outcome: "not_ready"; reason: string }
  | { outcome: "sent"; messageId: string }
  | { outcome: "failed" | "needs_check"; messageId: string; reason: string };

type Claimed = {
  id: string; contact_id: string; kind: "outreach" | "reply"; step: number; subject: string; body: string; claimed_at: string;
};
type Settings = { send_mode: string; sender_name: string | null; postal_address: string | null };

async function loadSettings(db: SupabaseClient, workspaceId: string): Promise<Settings | null> {
  return mustOrNull(
    await db.from("workspaces").select("send_mode, sender_name, postal_address").eq("id", workspaceId).maybeSingle<Settings>(),
    "read the sending mode",
  );
}

const canSend = (settings: Settings | null): settings is Settings => settings?.send_mode === "test" || settings?.send_mode === "live";

/** An email that was being sent for 15 minutes may have gone out. A person must look. It is never sent again. */
export async function markStuckMessages(workspaceId: string, now: Date = new Date()): Promise<number> {
  const stuck = must(
    await createAdminClient().from("messages")
      .update({ status: "needs_check", error: "Sending stopped halfway. Look in the mailbox to see if it was sent." })
      .eq("workspace_id", workspaceId).eq("status", "sending")
      .lt("claimed_at", new Date(now.getTime() - stuckAfterMs).toISOString()).select("id"),
    "check for stuck emails",
  );
  return stuck.length;
}

/** Moves approved messages to the buyer's next working hour, so that claiming never picks one too early. Approval stays. */
export async function holdUntilBuyersAreOpen(workspaceId: string, now: Date): Promise<number> {
  const db = createAdminClient();
  const soon = new Date(now.getTime() + marginMs);
  const moves = new Map<string, string[]>();
  let after = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    const page = must(
      await db.from("messages")
        .select("id, contact:contacts!messages_contact_id_fkey(company:companies!contacts_company_id_fkey(country, city, status))")
        .eq("workspace_id", workspaceId).eq("status", "approved")
        .lte("send_after", new Date(now.getTime() + clockDriftMs).toISOString())
        .gt("id", after).order("id").limit(500),
      "load the approved emails",
    ) as unknown as { id: string; contact: { company: { country: string | null; city: string | null; status: string } } }[];
    for (const { id, contact } of page) {
      if (contact.company.status === "stopped") continue;
      const zone = buyerTimeZone(contact.company);
      if (isWithinSendingHours(now, zone) && isWithinSendingHours(soon, zone)) continue;
      const next = nextSendingTime(soon, zone).toISOString();
      moves.set(next, [...(moves.get(next) ?? []), id]);
    }
    if (page.length < 500) break;
    after = page[page.length - 1].id;
  }
  let moved = 0;
  for (const [next, ids] of moves) {
    for (let from = 0; from < ids.length; from += 100) {
      const move = (some: string[]) =>
        db.from("messages").update({ send_after: next }).in("id", some).eq("status", "approved").select("id");
      const batch = ids.slice(from, from + 100);
      const { data, error } = await move(batch);
      moved += data?.length ?? 0;
      if (!error) continue;
      // The database refuses to touch a buyer who was just stopped. That must not hold up the others.
      for (const id of batch) moved += (await move([id])).data?.length ?? 0;
    }
  }
  return moved;
}

/** Takes one approved message and tries to send it once. */
export async function sendNext(workspaceId: string, options: MailOptions = {}): Promise<SendResult> {
  const now = options.now ?? (() => new Date());
  const db = createAdminClient();
  await markStuckMessages(workspaceId);

  const settings = await loadSettings(db, workspaceId);
  if (!canSend(settings)) return { outcome: "off" };
  let mailbox: Mailbox;
  try {
    if (settings.send_mode === "test") {
      const inbox = chooseRecipient({ mode: "test", buyer: null, testInbox: process.env.TEST_INBOX });
      if (!inbox.ok) throw new MailRefusedError(inbox.reason);
    }
    stopLinks(workspaceId, workspaceId);
    mailbox = options.mailbox ?? getMailbox();
    await mailbox.transport.check();
  } catch (error) {
    return { outcome: "not_ready", reason: error instanceof Error ? error.message : "The mailbox cannot be used." };
  }

  await dropLateFollowUps(workspaceId, now());
  await holdUntilBuyersAreOpen(workspaceId, now());
  const [message] = must(await db.rpc("claim_next_message", { p_workspace: workspaceId }), "claim an email") as Claimed[];
  if (!message) return { outcome: "nothing" };
  // So that confirming an uncertain result later can record which mode it really went out in.
  await db.from("messages").update({ attempt_mode: settings.send_mode }).eq("id", message.id);

  let contact: Contact | null = null;
  let delivery: Delivery;
  let answeredAt: string | null = null;
  try {
    contact = await loadContact(db, workspaceId, message.contact_id);
    if (!contact) throw new MailRefusedError("The contact was deleted.");
    const earlier = await loadSent(db, workspaceId, contact.id);
    const continued = await emailToContinue(db, workspaceId, message, earlier);
    answeredAt = continued?.receivedAt ?? null;
    const thread = await mailbox.transport.prepare(continued?.providerId ?? null);
    delivery = { ...(await lastCheck(db, workspaceId, message, contact, earlier.at(-1), now())), thread };
  } catch (error) {
    // Nothing has left yet, so this is a certain "not sent".
    const reason = error instanceof MailRefusedError ? error.message : "Something went wrong before this email left. It was not sent.";
    return saveProblem(db, workspaceId, contact, message.id, "failed", reason);
  }

  let sent: SentEmail;
  try {
    sent = await deliver(mailbox.transport, delivery);
  } catch (error) {
    if (error instanceof MailRefusedError) return saveProblem(db, workspaceId, contact, message.id, "failed", error.message);
    const reason = "It is not known whether this email was sent. Look in the mailbox before you do anything.";
    return saveProblem(db, workspaceId, contact, message.id, "needs_check", reason);
  }
  return saveSent(db, workspaceId, contact, message, sent, String(delivery.mode), now(), answeredAt);
}

/** Reads everything that can forbid the email again, at the last moment. */
async function lastCheck(
  db: SupabaseClient, workspaceId: string, message: Claimed, contact: Contact, previous: SentMessage | undefined, now: Date,
): Promise<Omit<Delivery, "thread">> {
  const [settings, person, stillOurs, replied, suppressed] = await Promise.all([
    loadSettings(db, workspaceId),
    loadContact(db, workspaceId, contact.id),
    db.from("messages").select("id").eq("id", message.id).eq("status", "sending").eq("claimed_at", message.claimed_at),
    hasRealReply(db, workspaceId, contact.id),
    contact.email ? isSuppressed(db, workspaceId, contact.email) : false,
  ]);
  if (!canSend(settings)) throw new MailRefusedError("Sending was switched off before this email left. Approve it again to send it.");
  if (must(stillOurs, "check the email").length !== 1) throw new MailRefusedError("This email is no longer waiting to be sent.");
  if (!person || person.email !== contact.email) throw new MailRefusedError("The buyer's address changed before this email left.");
  if (suppressed || person.company.status === "stopped") throw new MailRefusedError("The buyer asked to stop or is blocked.");
  if (message.kind === "outreach" && replied) throw new MailRefusedError("The buyer has already replied.");
  if ((message.kind === "reply" || message.step > 1) && previous && previous.sent_mode !== settings.send_mode) {
    throw new MailRefusedError("The earlier email was sent in another sending mode, so this buyer cannot get the next one.");
  }
  if (!isWithinSendingHours(now, buyerTimeZone(person.company))) {
    throw new MailRefusedError("It is outside the buyer's working hours. Approve it again to send it later.");
  }

  const links = stopLinks(message.id, workspaceId);
  let text: string;
  try {
    text = addFooter(message.body, {
      senderName: settings.sender_name ?? "", postalAddress: settings.postal_address ?? "", stopLink: links.page,
    });
  } catch (error) {
    throw new MailRefusedError(error instanceof Error ? error.message : "The address and stop link could not be added.");
  }
  return {
    mode: settings.send_mode,
    buyer: person.email,
    fromName: settings.sender_name ?? "",
    subject: message.subject,
    text,
    unsubscribeUrl: message.kind === "outreach" ? links.oneClick : null,
  };
}

async function emailToContinue(
  db: SupabaseClient, workspaceId: string, message: Claimed, earlier: SentMessage[],
): Promise<{ providerId: string; receivedAt: string | null } | null> {
  if (message.kind === "outreach") {
    if (message.step === 1) return null;
    const previous = earlier.findLast(({ kind }) => kind === "outreach")?.provider_id;
    if (!previous) throw new MailRefusedError("The first email was not sent, so there is nothing to follow up.");
    return { providerId: previous, receivedAt: null };
  }
  const replies = must(
    await db.from("replies").select("id, provider_id, received_at").eq("workspace_id", workspaceId).eq("contact_id", message.contact_id)
      .or(realReply).order("received_at", { ascending: false }),
    "load the replies",
  );
  const answered = replies.find(({ id }) => answerIdFor(id) === message.id) ?? replies[0];
  if (!answered) throw new MailRefusedError("There is no reply to answer.");
  return { providerId: answered.provider_id, receivedAt: answered.received_at };
}

async function saveProblem(
  db: SupabaseClient, workspaceId: string, contact: Contact | null, messageId: string, outcome: "failed" | "needs_check", reason: string,
): Promise<SendResult> {
  const { error } = await db.from("messages").update({ status: outcome, error: reason }).eq("id", messageId).eq("status", "sending");
  if (error) console.error("The result of an email was not saved. It will be marked for checking.");
  if (contact) await note(workspaceId, contact.company.id, outcome === "failed" ? "Email not sent" : "Email needs a check", reason);
  return { outcome, messageId, reason };
}

async function saveSent(
  db: SupabaseClient, workspaceId: string, contact: Contact, message: Claimed, sent: SentEmail, mode: string, at: Date,
  answeredAt: string | null,
): Promise<SendResult> {
  const companyId = contact.company.id;
  const values = {
    status: "sent", sent_at: at.toISOString(), provider_id: sent.messageId, thread_id: sent.threadId, sent_mode: mode, error: null,
  };
  // Saving again is safe. Sending again is not.
  if (!(await saveWithRetries(db, message.id, values))) {
    const reason = "The email was sent, but the result could not be saved. Look in the mailbox.";
    return saveProblem(db, workspaceId, contact, message.id, "needs_check", reason);
  }
  const lead = await db.from("companies").update({ status: "contacted" }).eq("id", companyId).eq("workspace_id", workspaceId).eq("status", "new");
  // Only the answered reply and older ones. A newer reply still waits for the owner.
  const reply = answeredAt
    ? await db.from("replies").update({ handled_at: at.toISOString() }).eq("workspace_id", workspaceId).eq("contact_id", contact.id)
        .is("handled_at", null).lte("received_at", answeredAt)
    : null;
  if (lead.error || reply?.error) console.error("An email was sent, but the lead was not updated.");
  const action = message.kind === "reply" ? "Answer sent" : ["First email sent", "Follow-up for day 3 sent", "Follow-up for day 7 sent"][message.step - 1];
  await note(workspaceId, companyId, action, mode === "test" ? "Test mode: it went to the test inbox." : undefined);
  return { outcome: "sent", messageId: message.id };
}

async function saveWithRetries(db: SupabaseClient, id: string, values: { provider_id: string } & Record<string, unknown>): Promise<boolean> {
  for (const wait of [0, 300, 1500]) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    const { data } = await db.from("messages").update(values).eq("id", id).in("status", ["sending", "needs_check"]).select("id");
    if (data?.length === 1) return true;
    // The first try may have been saved although its answer was lost.
    const saved = await db.from("messages").select("id").eq("id", id).eq("provider_id", values.provider_id);
    if (saved.data?.length === 1) return true;
  }
  return false;
}
