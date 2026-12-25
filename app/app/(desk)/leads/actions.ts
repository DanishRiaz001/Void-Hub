"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import {
  companyChanges, companyForm, contactChanges, contactForm, newLeadForm, permissionForm, readForm,
  type CompanyDetails, type ContactDetails, type HistoryEntry, type LeadFormState,
} from "@/lib/leads/forms";
import { requireWorkspace } from "@/lib/workspace";

type Desk = Awaited<ReturnType<typeof requireWorkspace>>;
type Refusal = { code: string; message: string };

const id = z.uuid();
const notSaved = "This could not be saved. Wait a minute and try again.";
const gone = "This lead is no longer here. Go back to Leads.";
const historyFailed = "Your change is saved, but it could not be added to the history. Reload the page to see it.";

async function addHistory(desk: Desk, companyId: string, entries: HistoryEntry[]): Promise<boolean> {
  try {
    for (const entry of entries) await logActivity({ workspaceId: desk.workspace.id, companyId, ...entry });
    return true;
  } catch {
    return false;
  }
}

type Known = { id: string; name: string; is_finding: boolean };
const linkTo = (company: Known | null | undefined) => (company ? { href: `/leads/${company.id}`, name: company.name } : undefined);

async function alreadySaved({ supabase, workspace }: Desk, refusal: Refusal, domain: string | null, email: string | null): Promise<LeadFormState | null> {
  if (refusal.code !== "23505") return null;
  if (domain && refusal.message.includes("companies_workspace_id_domain_key")) {
    const { data } = await supabase.from("companies").select("id, name, is_finding").eq("workspace_id", workspace.id).eq("domain", domain).maybeSingle<Known>();
    if (data?.is_finding) return { errors: { website: `This is the website of ${data.name}, which is in your search results.` } };
    return { errors: { website: "You already have a lead with this website." }, existing: linkTo(data) };
  }
  if (email && refusal.message.includes("contacts_workspace_id_email_key")) {
    const { data } = await supabase
      .from("contacts")
      .select("company:companies!contacts_company_id_fkey(id, name, is_finding)")
      .eq("workspace_id", workspace.id)
      .eq("email", email)
      .maybeSingle<{ company: Known }>();
    if (data?.company.is_finding) return { errors: { email: `This email belongs to ${data.company.name}, which is in your search results.` } };
    return { errors: { email: "You already have a contact with this email." }, existing: linkTo(data?.company) };
  }
  return null;
}

const typed = (form: FormData) =>
  Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string" && !entry[0].startsWith("$")));

export async function addLead(_previous: LeadFormState, form: FormData): Promise<LeadFormState> {
  const desk = await requireWorkspace();
  const { data, state } = readForm(newLeadForm, form);
  if (!data) return state;
  const saved = await desk.supabase.rpc("add_lead", { p_workspace: desk.workspace.id, p_lead: data });
  if (saved.error) {
    return { values: typed(form), ...((await alreadySaved(desk, saved.error, data.domain, data.email)) ?? { error: notSaved }) };
  }
  await addHistory(desk, saved.data, [{ action: "Lead added by hand", detail: `Found at: ${data.source_url}` }]);
  revalidatePath("/leads");
  redirect(`/leads/${saved.data}`);
}

export async function saveCompany(companyId: string, _previous: LeadFormState, form: FormData): Promise<LeadFormState> {
  const desk = await requireWorkspace();
  const { data, state } = readForm(companyForm, form);
  if (!data) return state;
  if (!id.safeParse(companyId).success) return { error: gone };
  const { data: before } = await desk.supabase
    .from("companies")
    .select("name, domain, country, city, buyer_type, notes")
    .eq("workspace_id", desk.workspace.id)
    .eq("id", companyId)
    .maybeSingle<CompanyDetails>();
  if (!before) return { values: typed(form), error: gone };

  const { data: changed, error } = await desk.supabase
    .from("companies").update(data).eq("workspace_id", desk.workspace.id).eq("id", companyId).select("id");
  if (error) return { values: typed(form), ...((await alreadySaved(desk, error, data.domain, null)) ?? { error: notSaved }) };
  if (changed.length === 0) return { values: typed(form), error: gone };
  revalidatePath("/leads");
  if (!(await addHistory(desk, companyId, companyChanges(before, data)))) return { values: typed(form), error: historyFailed };
  redirect(`/leads/${companyId}`);
}

export async function addContact(companyId: string, _previous: LeadFormState, form: FormData): Promise<LeadFormState> {
  const desk = await requireWorkspace();
  const { data, state } = readForm(contactForm, form);
  if (!data) return state;
  if (!id.safeParse(companyId).success) return { error: gone };
  const { error } = await desk.supabase.from("contacts").insert({ ...data, workspace_id: desk.workspace.id, company_id: companyId });
  if (error) return { values: typed(form), ...((await alreadySaved(desk, error, null, data.email)) ?? { error: notSaved }) };
  revalidatePath("/leads");
  const entry = { action: "Contact added", detail: data.full_name ?? data.email ?? "No name yet" };
  if (!(await addHistory(desk, companyId, [entry]))) return { error: historyFailed };
  redirect(`/leads/${companyId}`);
}

export async function saveContact(companyId: string, contactId: string, _previous: LeadFormState, form: FormData): Promise<LeadFormState> {
  const desk = await requireWorkspace();
  const { data, state } = readForm(contactForm, form);
  if (!data) return state;
  if (!id.safeParse(companyId).success || !id.safeParse(contactId).success) return { error: gone };
  const { data: before } = await desk.supabase
    .from("contacts")
    .select("full_name, role, email, phone, social_url, source_url, permission_ok")
    .eq("workspace_id", desk.workspace.id)
    .eq("company_id", companyId)
    .eq("id", contactId)
    .maybeSingle<ContactDetails & { permission_ok: boolean }>();
  if (!before) return { values: typed(form), error: gone };

  const losesPermission = before.permission_ok && before.email !== null && before.email !== data.email;
  const { data: changed, error } = await desk.supabase
    .from("contacts")
    .update(losesPermission ? { ...data, permission_ok: false, permission_note: null } : data)
    .eq("workspace_id", desk.workspace.id)
    .eq("id", contactId)
    .select("id");
  if (error) return { values: typed(form), ...((await alreadySaved(desk, error, null, data.email)) ?? { error: notSaved }) };
  if (changed.length === 0) return { values: typed(form), error: gone };
  revalidatePath("/leads");

  const entries = contactChanges(before, data);
  if (losesPermission) entries.push({ action: "Permission removed", detail: "It was given for the old email address." });
  if (!(await addHistory(desk, companyId, entries))) return { values: typed(form), error: historyFailed };
  redirect(`/leads/${companyId}`);
}

export async function confirmPermission(companyId: string, contactId: string, _previous: LeadFormState, form: FormData): Promise<LeadFormState> {
  const desk = await requireWorkspace();
  const { data, state } = readForm(permissionForm, form);
  if (!data) return state;
  const values = typed(form);
  if (!id.safeParse(companyId).success || !id.safeParse(contactId).success) return { values, error: gone };
  const { data: company } = await desk.supabase
    .from("companies").select("country, status").eq("workspace_id", desk.workspace.id).eq("id", companyId).maybeSingle();
  if (!company) return { values, error: gone };
  if (company.status === "stopped") return { values, error: "This company is stopped. Do not contact it." };
  if (company.country) {
    const { data: rule, error } = await desk.supabase.from("country_rules").select("rule").eq("country", company.country).maybeSingle();
    if (error) return { values, error: notSaved };
    if (rule?.rule === "blocked") return { values, error: "We do not email this country, even with permission." };
  }
  const { data: changed, error } = await desk.supabase
    .from("contacts")
    .update({ permission_ok: true, permission_note: data.permission_note })
    .eq("workspace_id", desk.workspace.id)
    .eq("company_id", companyId)
    .eq("id", contactId)
    .select("id");
  if (error) return { values, error: notSaved };
  if (changed.length === 0) return { values, error: gone };
  revalidatePath("/leads", "layout");
  return (await addHistory(desk, companyId, [{ action: "Permission given", detail: data.permission_note }])) ? {} : { error: historyFailed };
}

export async function removePermission(companyId: string, contactId: string): Promise<LeadFormState> {
  const desk = await requireWorkspace();
  if (!id.safeParse(companyId).success || !id.safeParse(contactId).success) return { error: gone };
  const { data: changed, error } = await desk.supabase
    .from("contacts")
    .update({ permission_ok: false, permission_note: null })
    .eq("workspace_id", desk.workspace.id)
    .eq("company_id", companyId)
    .eq("id", contactId)
    .select("id");
  if (error) return { error: notSaved };
  if (changed.length === 0) return { error: gone };
  revalidatePath("/leads", "layout");
  return (await addHistory(desk, companyId, [{ action: "Permission removed", detail: "Removed by you." }])) ? {} : { error: historyFailed };
}

export async function stopCompany(companyId: string): Promise<LeadFormState> {
  const desk = await requireWorkspace();
  if (!id.safeParse(companyId).success) return { error: gone };
  const { error } = await desk.supabase.rpc("stop_company", { p_workspace: desk.workspace.id, p_company: companyId });
  if (error) return { error: error.code === "P0002" ? gone : "This could not be stopped. Wait a minute and try again." };
  revalidatePath("/leads", "layout");
  const entry = { action: "You stopped contacting this company", detail: "Waiting messages were cancelled and its email addresses are blocked." };
  return (await addHistory(desk, companyId, [entry])) ? {} : { error: historyFailed };
}

export async function deleteContact(companyId: string, contactId: string): Promise<LeadFormState> {
  const desk = await requireWorkspace();
  if (!id.safeParse(companyId).success || !id.safeParse(contactId).success) return { error: gone };
  const { error } = await desk.supabase.rpc("delete_contact", { p_workspace: desk.workspace.id, p_contact: contactId });
  if (error?.code === "55006") return { error: "A message to this person is being sent right now. Try again in 15 minutes." };
  if (error) return { error: error.code === "P0002" ? gone : "This could not be deleted. Nothing was changed. Try again in a minute." };
  revalidatePath("/leads", "layout");
  const entry = { action: "Contact deleted", detail: "Their details, messages and replies were removed. A saved email address stays blocked." };
  return (await addHistory(desk, companyId, [entry])) ? {} : { error: historyFailed };
}
