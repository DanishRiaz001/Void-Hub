import type { AdminClient } from "@/lib/jobs/types";
import { toPlainDomain } from "@/lib/search";
import { readProfileAddress } from "./profile-address";

type ProfileRow = { id: string; name: string; website: string; profile_url: string };

export async function stoppedAmong(db: AdminClient, workspaceId: string, emails: string[]): Promise<Set<string>> {
  if (emails.length === 0) return new Set();
  const { data, error } = await db.from("suppressions").select("email").eq("workspace_id", workspaceId).in("email", [...new Set(emails)]);
  if (error) throw new Error("Could not check who asked to stop.");
  return new Set(data.map(({ email }) => email as string));
}

/** Companies you have and addresses that are blocked, for one website. Domains hold only letters, numbers, dots and lines. */
async function knownFor(db: AdminClient, workspaceId: string, domain: string) {
  const [companies, blocked] = await Promise.all([
    db.from("companies").select("id, domain").eq("workspace_id", workspaceId).or(`domain.eq.${domain},domain.like.*.${domain}`).order("created_at").returns<{ id: string; domain: string }[]>(),
    db.from("suppressions").select("email").eq("workspace_id", workspaceId).or(`email.like.*@${domain},email.like.*.${domain}`).limit(1),
  ]);
  if (companies.error || blocked.error) throw new Error("Could not load the companies you already know.");
  const same = companies.data.filter((company) => company.domain === domain || toPlainDomain(company.domain) === domain);
  return { companyId: (same.find((company) => company.domain === domain) ?? same[0])?.id ?? null, blocked: blocked.data.length > 0 };
}

async function addFinding(db: AdminClient, workspaceId: string, searchId: string, profile: ProfileRow): Promise<string | null> {
  const added = await db.from("companies").upsert(
    { workspace_id: workspaceId, search_id: searchId, name: profile.name.slice(0, 200), domain: profile.website, source_url: profile.profile_url, is_finding: true },
    { onConflict: "workspace_id,domain", ignoreDuplicates: true },
  );
  if (added.error) throw new Error("Could not save the companies.");
  return (await knownFor(db, workspaceId, profile.website)).companyId;
}

const atOnce = 40;

/** A page that is already written at one of your contacts belongs to that company, also when that company is stopped. */
export async function linkKnownPages(db: AdminClient, workspaceId: string, searchId: string): Promise<void> {
  const { data, error } = await db
    .from("social_profiles")
    .select("id, profile_url")
    .eq("workspace_id", workspaceId)
    .eq("search_id", searchId)
    .is("company_id", null)
    .order("id")
    .limit(500)
    .returns<{ id: string; profile_url: string }[]>();
  if (error) throw new Error("Could not load the social pages.");

  for (let start = 0; start < data.length; start += atOnce) {
    const some = data.slice(start, start + atOnce);
    const contacts = await db
      .from("contacts")
      .select("company_id, social_url")
      .eq("workspace_id", workspaceId)
      .or(some.map(({ profile_url }) => `social_url.ilike.*${profile_url.replace("https://www.", "")}*`).join(","))
      .returns<{ company_id: string; social_url: string }[]>();
    if (contacts.error) throw new Error("Could not load the contacts you already know.");
    const companyOf = new Map(contacts.data.map(({ company_id, social_url }) => [readProfileAddress(social_url)?.url, company_id]));
    for (const { id, profile_url } of some) {
      const company_id = companyOf.get(profile_url);
      if (!company_id) continue;
      const saved = await db.from("social_profiles").update({ company_id }).eq("workspace_id", workspaceId).eq("id", id);
      if (saved.error) throw new Error("Could not save the social pages.");
    }
  }
}

/** Every page with a website becomes a normal finding, or is linked to the company you already have. */
export async function linkCompanies(db: AdminClient, workspaceId: string, searchId: string): Promise<void> {
  const { data, error } = await db
    .from("social_profiles")
    .select("id, name, website, profile_url")
    .eq("workspace_id", workspaceId)
    .eq("search_id", searchId)
    .is("company_id", null)
    .not("website", "is", null)
    .order("found_at")
    .order("id")
    .limit(500)
    .returns<ProfileRow[]>();
  if (error) throw new Error("Could not load the social pages.");

  for (const profile of data) {
    const known = await knownFor(db, workspaceId, profile.website);
    if (!known.companyId && known.blocked) {
      const gone = await db.from("social_profiles").delete().eq("workspace_id", workspaceId).eq("id", profile.id);
      if (gone.error) throw new Error("Could not save the social pages.");
      continue;
    }
    const company_id = known.companyId ?? (await addFinding(db, workspaceId, searchId, profile));
    const saved = await db.from("social_profiles").update({ company_id }).eq("workspace_id", workspaceId).eq("id", profile.id);
    if (saved.error) throw new Error("Could not save the social pages.");
  }
}
