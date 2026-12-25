import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type CompanyStatus, exportLeads, type LeadToExport } from "@/lib/csv";
import { allPages } from "./all-pages";
import type { Existing } from "./prepare";

type SavedCompany = LeadToExport["company"] & { id: string };
type SavedContact = NonNullable<LeadToExport["contact"]> & { id: string; company_id: string };

function pagesOf<Row extends Record<Key, string>, Key extends string>(
  supabase: SupabaseClient,
  workspaceId: string,
  { table, columns, key, where = {} }: { table: string; columns: string; key: Key; where?: Record<string, (string | number | boolean)[]> },
): Promise<Row[]> {
  return allPages<Row, Key>(key, async (after) => {
    let query = supabase.from(table).select(columns).eq("workspace_id", workspaceId);
    for (const [column, values] of Object.entries(where)) query = query.in(column, values);
    const { data, error } = await (after === null ? query : query.gt(key, after)).order(key).limit(1000).overrideTypes<Row[], { merge: false }>();
    if (error) throw new Error(`Could not read ${table}: ${error.message}`);
    return data as Row[];
  });
}

type ExistingCompany = { id: string; domain: string; status: CompanyStatus; is_finding: boolean };

// A search result that the owner has not saved is not a lead yet, so it does not make a row a duplicate.
export async function loadExisting(supabase: SupabaseClient, workspaceId: string): Promise<Existing> {
  const [companies, contacts, blocked, messages] = await Promise.all([
    pagesOf<ExistingCompany, "id">(supabase, workspaceId, { table: "companies", columns: "id, domain, status, is_finding", key: "id" }),
    pagesOf<{ id: string; company_id: string; email: string | null }, "id">(supabase, workspaceId, {
      table: "contacts",
      columns: "id, company_id, email",
      key: "id",
    }),
    pagesOf<{ email: string }, "email">(supabase, workspaceId, { table: "suppressions", columns: "email", key: "email" }),
    pagesOf<{ id: string; contact_id: string }, "id">(supabase, workspaceId, {
      table: "messages",
      columns: "id, contact_id",
      key: "id",
      where: { kind: ["outreach"], step: [1], status: ["draft", "approved"] },
    }),
  ]);
  const companyById = new Map(companies.map((company) => [company.id, company]));
  const waiting = new Set(messages.map(({ contact_id }) => contact_id));
  const people = contacts.flatMap(({ id, company_id, email }) => {
    const company = companyById.get(company_id);
    return email && company ? [{ email, company, isWaiting: waiting.has(id) }] : [];
  });
  return {
    domains: companies.filter(({ is_finding }) => !is_finding).map(({ domain }) => domain),
    emails: people.filter(({ company }) => !company.is_finding).map(({ email }) => email),
    blockedEmails: blocked.map(({ email }) => email),
    statusByDomain: new Map(companies.map(({ domain, status }) => [domain, status])),
    statusByEmail: new Map(people.map(({ email, company }) => [email, company.status])),
    waitingEmails: new Set(people.filter(({ isWaiting }) => isWaiting).map(({ email }) => email)),
  };
}

export async function exportWorkspace(supabase: SupabaseClient, workspaceId: string): Promise<string> {
  const [companies, contacts] = await Promise.all([
    pagesOf<SavedCompany, "id">(supabase, workspaceId, {
      table: "companies",
      columns: "id, name, domain, country, city, buyer_type, status, notes, created_at",
      key: "id",
      where: { is_finding: [false] },
    }),
    pagesOf<SavedContact, "id">(supabase, workspaceId, {
      table: "contacts",
      columns: "id, company_id, full_name, role, email, phone, social_url, source_url",
      key: "id",
    }),
  ]);
  const people = Map.groupBy(contacts, ({ company_id }) => company_id);
  companies.sort((a, b) => a.name.localeCompare(b.name, "en"));
  return exportLeads(companies.flatMap((company) => (people.get(company.id) ?? [null]).map((contact) => ({ company, contact }))));
}
