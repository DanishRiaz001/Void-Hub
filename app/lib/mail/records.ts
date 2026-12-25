import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AiProvider, ProductRecord } from "@/lib/ai";
import { logActivity } from "@/lib/activity";
import { getProduct } from "@/lib/products/records";
import type { Mailbox } from "./types";

export type MailOptions = { mailbox?: Mailbox; now?: () => Date; ai?: AiProvider };

export const realReply = "label.is.null,label.neq.auto_reply";

export type Company = {
  id: string;
  name: string;
  country: string | null;
  city: string | null;
  buyer_type: string | null;
  what_they_sell: string | null;
  offer_product_id: string | null;
  status: string;
};
export type Contact = { id: string; full_name: string | null; email: string | null; company: Company };

export type SentMessage = {
  id: string;
  kind: "outreach" | "reply";
  step: number;
  subject: string;
  body: string;
  product_id: string | null;
  sent_at: string;
  provider_id: string | null;
  sent_mode: string | null;
};

type Result<T> = { data: T; error: { code?: string } | null };

export function mustOrNull<T>({ data, error }: Result<T>, doing: string): T | null {
  // Database errors can quote the row, so only the code is kept.
  if (error) throw new Error(`Could not ${doing} (${error.code || "no answer"}).`);
  return data ?? null;
}

export function must<T>(result: Result<T>, doing: string): NonNullable<T> {
  const data = mustOrNull(result, doing);
  if (data === null || data === undefined) throw new Error(`Could not ${doing} (nothing found).`);
  return data;
}

export async function loadContact(db: SupabaseClient, workspaceId: string, id: string): Promise<Contact | null> {
  const found = await db
    .from("contacts")
    .select("id, full_name, email, company:companies!contacts_company_id_fkey(id, name, country, city, buyer_type, what_they_sell, offer_product_id, status)")
    .eq("workspace_id", workspaceId)
    .eq("id", id)
    .maybeSingle<Contact>();
  return mustOrNull(found, "load the contact");
}

export async function loadSent(db: SupabaseClient, workspaceId: string, contactId: string): Promise<SentMessage[]> {
  const found = await db
    .from("messages")
    .select("id, kind, step, subject, body, product_id, sent_at, provider_id, sent_mode")
    .eq("workspace_id", workspaceId)
    .eq("contact_id", contactId)
    .eq("status", "sent")
    .not("sent_at", "is", null)
    .order("sent_at");
  return must(found, "load the sent emails") as SentMessage[];
}

export async function isSuppressed(db: SupabaseClient, workspaceId: string, email: string): Promise<boolean> {
  const found = await db.from("suppressions").select("email").eq("workspace_id", workspaceId).eq("email", email).limit(1);
  return must(found, "read the blocked list").length > 0;
}

export async function hasRealReply(db: SupabaseClient, workspaceId: string, contactId: string): Promise<boolean> {
  const found = await db
    .from("replies").select("id").eq("workspace_id", workspaceId).eq("contact_id", contactId).or(realReply).limit(1);
  return must(found, "read the replies").length > 0;
}

export async function loadProduct(db: SupabaseClient, workspaceId: string, id: string | null): Promise<ProductRecord | null> {
  const product = id ? await getProduct(db, workspaceId, id) : null;
  if (!product) return null;
  return {
    ...product,
    sample_price: product.sample_price === null ? null : Number(product.sample_price),
    price_tiers: product.price_tiers.map((tier) => ({ min_quantity: tier.min_quantity, unit_price: Number(tier.unit_price) })),
  };
}

export function replySubject(subject: string): string {
  let base = subject.replace(/\[[^\]]*\]/g, " ").replace(/[\p{Cc}\u2028\u2029]/gu, " ").replace(/\s+/g, " ").trim();
  while (/^(?:re|aw|sv|fwd?):/i.test(base)) base = base.replace(/^\w+:\s*/, "");
  return `Re: ${base || "our emails"}`.slice(0, 200);
}

/** A history entry never stops or repeats the work it describes. */
export async function note(workspaceId: string, companyId: string, action: string, detail?: string): Promise<void> {
  await logActivity({ workspaceId, companyId, action, detail }).catch(() => console.error("A history entry was not saved."));
}
