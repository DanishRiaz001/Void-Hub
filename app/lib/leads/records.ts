import "server-only";
import { cache } from "react";
import type { LeadStatus } from "@/components/ui/status-badge";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { requireWorkspace } from "@/lib/workspace";
import { nextStep, type StepMessage, type StepOrder, type StepReply } from "./next-step";
import { permissionFor, type CountryRule } from "./permission";
import { matchText, quoted, type LeadFilter } from "./search";

export const leadsPerPage = 25;
const historyLimit = 500;
const blockedLimit = 100;

type ContactRow = {
  id: string;
  full_name: string | null;
  role: string | null;
  email: string | null;
  phone: string | null;
  social_url: string | null;
  source_url: string;
  permission_ok: boolean;
  permission_note: string | null;
  messages: StepMessage[];
  replies: (StepReply & { body: string; received_at: string })[];
};
type CompanyRow = {
  id: string;
  name: string;
  domain: string;
  country: string | null;
  city: string | null;
  buyer_type: string | null;
  fit_score: number | null;
  fit_reason: string | null;
  status: LeadStatus;
  source_url: string | null;
  notes: string | null;
  created_at: string;
  contacts: ContactRow[];
  orders: StepOrder[];
  product: { name: string } | null;
};

// Two links join most of these tables, so each one is named.
const leadColumns = `id, name, domain, country, city, buyer_type, fit_score, fit_reason, status, source_url, notes, created_at,
  product:products!companies_offer_product_id_fkey(name),
  orders!orders_company_id_fkey(stage, unit_price, quote_approved_at, deposit_received_at, quality_approved_at, balance_received_at, created_at),
  contacts!contacts_company_id_fkey(id, full_name, role, email, phone, social_url, source_url, permission_ok, permission_note,
    messages!messages_contact_id_fkey(status, kind, step, send_after),
    replies!replies_contact_id_fkey(label, handled_at, body, received_at))`;

async function addFacts(companies: CompanyRow[]) {
  const { supabase, workspace } = await requireWorkspace();
  const emails = companies.flatMap(({ contacts }) => contacts.flatMap(({ email }) => email ?? []));
  const [rules, blocked] = await Promise.all([
    supabase.from("country_rules").select("country, rule").returns<{ country: string; rule: CountryRule }[]>(),
    emails.length
      ? supabase.from("suppressions").select("email").eq("workspace_id", workspace.id).in("email", emails)
      : { data: [], error: null },
  ]);
  if (rules.error || blocked.error) throw new Error("Could not load who may be contacted.");
  const ruleOf = new Map(rules.data.map(({ country, rule }) => [country, rule]));
  const blockedEmails = new Set(blocked.data.map(({ email }) => email as string));
  const now = new Date();

  return companies.map((company) => {
    const contacts = company.contacts.map((contact) => {
      const addressBlocked = contact.email !== null && blockedEmails.has(contact.email);
      const permission = permissionFor({
        stopped: company.status === "stopped",
        addressBlocked,
        country: company.country,
        rule: company.country ? ruleOf.get(company.country) : undefined,
        permissionOk: contact.permission_ok,
      });
      return { ...contact, addressBlocked, permission };
    });
    const next = nextStep(
      {
        status: company.status,
        contacts,
        messages: contacts.flatMap(({ messages }) => messages),
        replies: contacts.flatMap(({ replies }) => replies),
        orders: company.orders,
      },
      now,
    );
    return { ...company, contacts, next };
  });
}

export type Lead = Awaited<ReturnType<typeof addFacts>>[number];
export type LeadContact = Lead["contacts"][number];

export async function hasWorkspace(): Promise<boolean> {
  await requireUser();
  const { data, error } = await (await createClient()).from("workspaces").select("id").limit(1);
  if (error) throw new Error("Could not load the workspace.");
  return data.length > 0;
}

export async function listLeads({ q, status, page }: LeadFilter): Promise<{ leads: Lead[]; total: number; page: number }> {
  const { supabase, workspace } = await requireWorkspace();
  let query = supabase
    .from("companies")
    .select(`${leadColumns}${q ? ", match:contacts!contacts_company_id_fkey()" : ""}`, { count: "exact" })
    .eq("workspace_id", workspace.id)
    .eq("is_finding", false);
  if (status) query = query.eq("status", status);
  if (q) {
    const text = matchText(q);
    query = query
      .filter("match.full_name", "imatch", text)
      .or(`name.imatch.${quoted(text)},city.imatch.${quoted(text)},match.not.is.null`);
  }
  const from = (page - 1) * leadsPerPage;
  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .order("found_at", { referencedTable: "contacts" })
    .order("id", { referencedTable: "contacts" })
    .range(from, from + leadsPerPage - 1)
    .returns<CompanyRow[]>();
  const pastTheEnd = error?.code === "PGRST103" || data?.length === 0;
  if (pastTheEnd && page > 1) return listLeads({ q, status, page: 1 });
  if (error) throw new Error("Could not load the leads.");
  return { leads: await addFacts(data), total: count ?? 0, page };
}

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const getLead = cache(async (id: string): Promise<Lead | null> => {
  if (!uuid.test(id)) return null;
  const { supabase, workspace } = await requireWorkspace();
  const { data, error } = await supabase
    .from("companies")
    .select(leadColumns)
    .eq("workspace_id", workspace.id)
    .eq("is_finding", false)
    .eq("id", id)
    .order("found_at", { referencedTable: "contacts" })
    .order("id", { referencedTable: "contacts" })
    .maybeSingle<CompanyRow>();
  if (error) throw new Error("Could not load the lead.");
  return data ? (await addFacts([data]))[0] : null;
});

export async function getHistory(companyId: string) {
  const { supabase, workspace } = await requireWorkspace();
  const { data, count, error } = await supabase
    .from("activity")
    .select("id, action, detail, created_at", { count: "exact" })
    .eq("workspace_id", workspace.id)
    .eq("company_id", companyId)
    .order("id", { ascending: false })
    .limit(historyLimit)
    .returns<{ id: number; action: string; detail: string | null; created_at: string }[]>();
  if (error) throw new Error("Could not load the history.");
  return { entries: data, total: count ?? data.length };
}

export async function getBlockedEmails() {
  const { supabase, workspace } = await requireWorkspace();
  const { data, count, error } = await supabase
    .from("suppressions")
    .select("email, reason, created_at", { count: "exact" })
    .eq("workspace_id", workspace.id)
    .order("created_at", { ascending: false })
    .order("email")
    .limit(blockedLimit)
    .returns<{ email: string; reason: string; created_at: string }[]>();
  if (error) throw new Error("Could not load the blocked emails.");
  return { blocked: data, total: count ?? data.length };
}
