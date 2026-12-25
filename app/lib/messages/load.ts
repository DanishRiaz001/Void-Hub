import "server-only";
import type { LeadStatus } from "@/components/ui/status-badge";
import type { ReplyLabel } from "@/lib/ai";
import type { CountryRule } from "@/lib/leads/permission";
import { getMailbox } from "@/lib/mail/mailbox";
import { chooseRecipient } from "@/lib/mail/recipient";
import { createAdminClient } from "@/lib/supabase/admin";
import type { requireWorkspace } from "@/lib/workspace";
import type { CheckColumns } from "./check";
import { waitingReasons } from "./waiting";
import { whatsAppLink } from "./whatsapp";
import type { MessageKind, MessageStatus } from "./words";

export type Desk = Awaited<ReturnType<typeof requireWorkspace>>;

type Buyer = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  permission_ok: boolean;
  company: {
    id: string;
    name: string;
    country: string | null;
    city: string | null;
    buyer_type: string | null;
    fit_score: number | null;
    fit_reason: string | null;
    what_they_sell: string | null;
    status: LeadStatus;
    offer_product_id: string | null;
  };
};
export type MessageRow = CheckColumns & {
  id: string;
  kind: MessageKind;
  step: 1 | 2 | 3;
  subject: string;
  body: string;
  text_hash: string;
  status: MessageStatus;
  send_after: string;
  sent_at: string | null;
  claimed_at: string | null;
  error: string | null;
  product_id: string | null;
  product: { name: string; certificate_needed: boolean; certificate_path: string | null } | null;
  contact: Buyer;
};
export type ReplyRow = {
  id: string;
  body: string;
  label: ReplyLabel | null;
  summary: string | null;
  handled_at: string | null;
  received_at: string;
  contact: Buyer;
};

const buyer = `contact:contacts!messages_contact_id_fkey!inner(id, full_name, email, phone, permission_ok,
  company:companies!contacts_company_id_fkey!inner(id, name, country, city, buyer_type, fit_score, fit_reason, what_they_sell, status, offer_product_id))`;
const messageColumns = `id, kind, step, subject, body, text_hash, status, send_after, sent_at, claimed_at, error, product_id,
  check_score, check_tips, check_hash, check_improved,
  product:products!messages_product_id_fkey(name, certificate_needed, certificate_path), ${buyer}`;
const replyColumns = `id, body, label, summary, handled_at, received_at, ${buyer.replace("messages_", "replies_")}`;

export const openStatuses = ["needs_check", "failed", "draft", "approved", "sending"] as const;
const groups = [["needs_check"], ["failed"], ["draft"], ["approved", "sending"]];
const needsOwner = "label.is.null,label.not.in.(stop,auto_reply)";

export async function countWork({ supabase, workspace }: Desk) {
  const [messages, replies] = await Promise.all([
    supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspace.id)
      .in("status", ["needs_check", "failed", "draft"]),
    supabase
      .from("replies")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspace.id)
      .is("handled_at", null)
      .or(needsOwner),
  ]);
  if (messages.error || replies.error) throw new Error("Could not count the messages.");
  return { toCheck: messages.count ?? 0, replies: replies.count ?? 0 };
}

export async function listMessages({ supabase, workspace }: Desk, limit: number) {
  const results = await Promise.all(
    groups.map((statuses) =>
      supabase
        .from("messages")
        .select(messageColumns, { count: "exact" })
        .eq("workspace_id", workspace.id)
        .in("status", statuses)
        .order("created_at")
        .order("id")
        .limit(limit)
        .returns<MessageRow[]>(),
    ),
  );
  if (results.some(({ error }) => error)) throw new Error("Could not load the messages.");
  const all = results.flatMap(({ data }) => data ?? []);
  const total = results.reduce((sum, { count }) => sum + (count ?? 0), 0);
  return { messages: all.slice(0, limit), more: Math.max(0, total - limit) };
}

export async function listReplies({ supabase, workspace }: Desk, limit: number) {
  const { data, count, error } = await supabase
    .from("replies")
    .select(replyColumns, { count: "exact" })
    .eq("workspace_id", workspace.id)
    .order("received_at", { ascending: false })
    .order("id")
    .limit(limit)
    .returns<ReplyRow[]>();
  if (error) throw new Error("Could not load the replies.");
  return { replies: data, more: Math.max(0, (count ?? 0) - limit) };
}

export async function getMessage({ supabase, workspace }: Desk, id: string): Promise<MessageRow | null> {
  const { data, error } = await supabase
    .from("messages")
    .select(messageColumns)
    .eq("workspace_id", workspace.id)
    .eq("id", id)
    .maybeSingle<MessageRow>();
  if (error) throw new Error("Could not load the message.");
  return data;
}

export async function getReply({ supabase, workspace }: Desk, id: string): Promise<ReplyRow | null> {
  const { data, error } = await supabase
    .from("replies")
    .select(replyColumns)
    .eq("workspace_id", workspace.id)
    .eq("id", id)
    .maybeSingle<ReplyRow>();
  if (error) throw new Error("Could not load the reply.");
  return data;
}

export async function findForCompany({ supabase, workspace }: Desk, companyId: string) {
  const [company, messages, replies] = await Promise.all([
    supabase.from("companies").select("id, name").eq("workspace_id", workspace.id).eq("id", companyId).maybeSingle<{ id: string; name: string }>(),
    supabase
      .from("messages")
      .select("id, status, contact:contacts!messages_contact_id_fkey!inner(company_id)")
      .eq("workspace_id", workspace.id)
      .eq("contact.company_id", companyId)
      .in("status", openStatuses)
      .order("created_at")
      .returns<{ id: string; status: (typeof openStatuses)[number] }[]>(),
    supabase
      .from("replies")
      .select("id, contact:contacts!replies_contact_id_fkey!inner(company_id)")
      .eq("workspace_id", workspace.id)
      .eq("contact.company_id", companyId)
      .order("received_at", { ascending: false })
      .limit(1)
      .returns<{ id: string }[]>(),
  ]);
  if (company.error || messages.error || replies.error) throw new Error("Could not load the messages of this lead.");
  const [message] = messages.data.sort((a, b) => openStatuses.indexOf(a.status) - openStatuses.indexOf(b.status));
  return { company: company.data, messageId: message?.id ?? null, replyId: replies.data[0]?.id ?? null };
}

export async function isStopped({ supabase, workspace }: Desk, contact: Buyer): Promise<boolean> {
  if (contact.company.status === "stopped") return true;
  if (!contact.email) return false;
  const { data, error } = await supabase
    .from("suppressions")
    .select("email")
    .eq("workspace_id", workspace.id)
    .eq("email", contact.email)
    .maybeSingle();
  if (error) throw new Error("Could not check the do-not-contact list.");
  return data !== null;
}

function mailboxConnected(): boolean {
  try {
    getMailbox();
    return true;
  } catch {
    return false;
  }
}

async function lastSentMode({ supabase, workspace }: Desk, contactId: string): Promise<string | null | undefined> {
  const { data, error } = await supabase
    .from("messages")
    .select("sent_mode")
    .eq("workspace_id", workspace.id)
    .eq("contact_id", contactId)
    .eq("status", "sent")
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ sent_mode: string | null }>();
  if (error) throw new Error("Could not load the earlier email.");
  return data?.sent_mode;
}

export async function reasonsFor(desk: Desk, message: MessageRow, now: Date) {
  const { supabase, workspace } = desk;
  const { contact, product } = message;
  const { country, city } = contact.company;
  const [stopped, rule, used, earlierMode] = await Promise.all([
    isStopped(desk, contact),
    supabase.from("country_rules").select("rule").eq("country", country ?? "").maybeSingle<{ rule: CountryRule }>(),
    createAdminClient()
      .from("send_log")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspace.id)
      .gt("claimed_at", new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()),
    message.kind === "reply" || message.step > 1 ? lastSentMode(desk, contact.id) : undefined,
  ]);
  if (rule.error || used.error) throw new Error("Could not check what this message waits for.");
  return waitingReasons(
    {
      mode: workspace.send_mode,
      senderName: workspace.sender_name,
      postalAddress: workspace.postal_address,
      dailyCap: workspace.daily_cap,
      usedToday: used.count ?? 0,
      kind: message.kind,
      sendAfter: message.send_after,
      email: contact.email,
      stopped,
      country,
      city,
      rule: rule.data?.rule,
      permissionOk: contact.permission_ok,
      certificateMissing: Boolean(product?.certificate_needed && !product.certificate_path),
      mailboxConnected: mailboxConnected(),
      testInboxReady: chooseRecipient({ mode: "test", buyer: contact.email, testInbox: process.env.TEST_INBOX }).ok,
      earlierMode,
    },
    now,
  );
}

export type Turn = { id: string; from: "us" | "buyer"; text: string; subject: string | null; at: string; label: ReplyLabel | null };

const turnLimit = 50;

export async function getConversation({ supabase, workspace }: Desk, contactId: string): Promise<Turn[]> {
  const [sent, received] = await Promise.all([
    supabase
      .from("messages")
      .select("id, subject, body, sent_at, created_at")
      .eq("workspace_id", workspace.id)
      .eq("contact_id", contactId)
      .eq("status", "sent")
      .order("sent_at", { ascending: false })
      .limit(turnLimit)
      .returns<{ id: string; subject: string; body: string; sent_at: string | null; created_at: string }[]>(),
    supabase
      .from("replies")
      .select("id, body, label, received_at")
      .eq("workspace_id", workspace.id)
      .eq("contact_id", contactId)
      .order("received_at", { ascending: false })
      .limit(turnLimit)
      .returns<{ id: string; body: string; label: ReplyLabel | null; received_at: string }[]>(),
  ]);
  if (sent.error || received.error) throw new Error("Could not load the conversation.");
  return [
    ...sent.data.map(({ id, subject, body, sent_at, created_at }): Turn => (
      { id, from: "us", text: body, subject, at: sent_at ?? created_at, label: null }
    )),
    ...received.data.map(({ id, body, label, received_at }): Turn => (
      { id, from: "buyer", text: body, subject: null, at: received_at, label }
    )),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

export async function getOpenAnswer({ supabase, workspace }: Desk, contactId: string): Promise<MessageRow | null> {
  const { data, error } = await supabase
    .from("messages")
    .select(messageColumns)
    .eq("workspace_id", workspace.id)
    .eq("contact_id", contactId)
    .eq("kind", "reply")
    .in("status", openStatuses)
    .order("created_at", { ascending: false })
    .limit(1)
    .returns<MessageRow[]>();
  if (error) throw new Error("Could not load the answer.");
  return data[0] ?? null;
}

export const whatsAppFor = (contact: Buyer, turns: Turn[], stopped: boolean) =>
  whatsAppLink({
    phone: contact.phone,
    country: contact.company.country,
    stopped,
    labels: turns.filter(({ from }) => from === "buyer").map(({ label }) => label),
  });

// Every rule of step N is checked in the database. The company must belong to this workspace.
export async function mayWriteFirst({ workspace }: Desk, companyId: string): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("leads_to_write", { p_workspace: workspace.id, p_company: companyId });
  if (error) throw new Error("Could not check who may get a message.");
  return data.length > 0;
}
