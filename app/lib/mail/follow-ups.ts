import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AiError, writeMessage, type AiProvider } from "@/lib/ai";
import { buyerTimeZone, followUpTimes } from "@/lib/sending-hours";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  hasRealReply, isSuppressed, loadContact, loadProduct, must, note, replySubject, type Contact, type MailOptions,
} from "./records";

const hour = 60 * 60 * 1000;
const longestWait = 12 * 24 * hour;

export type FollowUpPlan = { step: 2 | 3; day: 3 | 7; sendAfter: Date; lastMoment: Date };

/** Day 3 ends when day 7 begins. Day 7 ends with that working day, and nothing comes after it. */
export function followUpPlan(sentAt: Date, timeZone: string): [FollowUpPlan, FollowUpPlan] {
  const [third, seventh] = followUpTimes(sentAt, timeZone);
  return [
    { ...third, lastMoment: seventh.sendAfter },
    { ...seventh, lastMoment: new Date(seventh.sendAfter.getTime() + 7 * hour) },
  ];
}

type First = { id: string; contact_id: string; subject: string; product_id: string | null; sent_at: string; sent_mode: string | null };

async function mayFollowUp(db: SupabaseClient, workspaceId: string, contactId: string): Promise<Contact | null> {
  const contact = await loadContact(db, workspaceId, contactId);
  if (!contact?.email || !["new", "contacted"].includes(contact.company.status)) return null;
  if (await isSuppressed(db, workspaceId, contact.email)) return null;
  return (await hasRealReply(db, workspaceId, contactId)) ? null : contact;
}

/** Cancels follow-ups whose day has passed. */
export async function dropLateFollowUps(workspaceId: string, now: Date): Promise<number> {
  const db = createAdminClient();
  const waiting = must(
    await db.from("messages").select("id, contact_id, step").eq("workspace_id", workspaceId)
      .eq("kind", "outreach").gt("step", 1).in("status", ["draft", "approved"]).lte("send_after", now.toISOString()),
    "load the follow-ups",
  ) as { id: string; contact_id: string; step: number }[];
  let dropped = 0;
  for (const message of waiting) {
    const [first] = must(
      await db.from("messages").select("sent_at").eq("workspace_id", workspaceId).eq("contact_id", message.contact_id)
        .eq("kind", "outreach").eq("step", 1).eq("status", "sent"),
      "load the first email",
    );
    const contact = first?.sent_at ? await loadContact(db, workspaceId, message.contact_id) : null;
    if (!contact) continue;
    const plan = followUpPlan(new Date(first.sent_at), buyerTimeZone(contact.company)).find(({ step }) => step === message.step);
    if (!plan || now < plan.lastMoment) continue;
    const changed = must(
      await db.from("messages").update({ status: "cancelled", error: "The day for this follow-up has passed." })
        .eq("id", message.id).in("status", ["draft", "approved"]).select("id"),
      "cancel a late follow-up",
    );
    dropped += changed.length;
  }
  return dropped;
}

export type FollowUpResult = { created: number; dropped: number; failed: number };

export async function prepareFollowUps(
  workspaceId: string,
  options: MailOptions & { limit?: number } = {},
): Promise<FollowUpResult> {
  const now = (options.now ?? (() => new Date()))();
  const db = createAdminClient();
  const result: FollowUpResult = { created: 0, dropped: await dropLateFollowUps(workspaceId, now), failed: 0 };
  const workspace = must(
    await db.from("workspaces").select("sender_name, send_mode").eq("id", workspaceId).single(),
    "load the workspace",
  );
  if (!workspace.sender_name) return result;

  const firsts = must(
    await db.from("messages").select("id, contact_id, subject, product_id, sent_at, sent_mode").eq("workspace_id", workspaceId)
      .eq("kind", "outreach").eq("step", 1).eq("status", "sent")
      .gt("sent_at", new Date(now.getTime() - longestWait).toISOString()).order("sent_at"),
    "load the sent emails",
  ) as First[];

  for (const first of firsts) {
    if (workspace.send_mode !== "off" && first.sent_mode !== workspace.send_mode) continue;
    const existing = must(
      await db.from("messages").select("step").eq("workspace_id", workspaceId).eq("contact_id", first.contact_id)
        .eq("kind", "outreach").gt("step", 1),
      "load the follow-ups",
    ).map(({ step }) => step);
    if (existing.length === 2) continue;
    const contact = await mayFollowUp(db, workspaceId, first.contact_id);
    if (!contact) continue;
    for (const plan of followUpPlan(new Date(first.sent_at), buyerTimeZone(contact.company))) {
      if (existing.includes(plan.step) || now >= plan.lastMoment) continue;
      if (result.created >= (options.limit ?? 20)) return result;
      try {
        if (await createDraft(db, workspaceId, workspace.sender_name, first, contact, plan, options.ai)) result.created += 1;
      } catch (error) {
        result.failed += 1;
        if (!(error instanceof AiError)) throw error;
        if (["provider_failed", "missing_setting", "fakes_refused"].includes(error.code)) return result;
      }
    }
  }
  return result;
}

async function createDraft(
  db: SupabaseClient, workspaceId: string, senderName: string, first: First, contact: Contact, plan: FollowUpPlan, ai?: AiProvider,
): Promise<boolean> {
  const { company } = contact;
  const product = await loadProduct(db, workspaceId, first.product_id ?? company.offer_product_id);
  if (!product) throw new AiError("invalid_input", "There is no product to offer", { task: "writeMessage" });
  const { body } = await writeMessage(
    {
      company: {
        company_name: company.name, country: company.country, city: company.city, buyer_type: company.buyer_type,
        what_they_sell: company.what_they_sell,
      },
      contactName: contact.full_name,
      product,
      step: plan.step,
      senderName,
    },
    ai,
  );
  const saved = await db.from("messages").insert({
    workspace_id: workspaceId, contact_id: contact.id, product_id: product.id, kind: "outreach", step: plan.step,
    subject: replySubject(first.subject), body, send_after: plan.sendAfter.toISOString(),
  }).select("id").single();
  if (saved.error?.code === "23505") return false;
  const { id } = must(saved, "save a follow-up");
  // A reply or a stop may have arrived while the draft was being written.
  if (!(await mayFollowUp(db, workspaceId, contact.id))) {
    must(
      await db.from("messages").update({ status: "cancelled" }).eq("id", id).in("status", ["draft", "approved"]).select("id"),
      "cancel a follow-up",
    );
    return false;
  }
  await note(workspaceId, company.id, `Follow-up for day ${plan.day} is ready to check`);
  return true;
}
