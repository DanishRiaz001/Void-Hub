import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { plainError } from "@/lib/jobs/queue";
import type { Network } from "./networks";

type Row = {
  id: string;
  network: Network;
  profile_url: string;
  handle: string;
  name: string;
  about: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  company: { id: string; domain: string; status: string; is_finding: boolean; search_id: string | null; read_problem: string | null } | null;
};
type JobRow = { status: "waiting" | "running" | "done" | "failed"; attempts: number; last_error: string | null };

export type ShownProfile = Omit<Row, "company"> & { state: string };
export type ProfilesView = { profiles: ShownProfile[]; working: boolean; hasRun: boolean; problem: string | null };

const mostShown = 100;

export function stateOf({ website, company }: Pick<Row, "website" | "company">, searchId: string): string {
  if (company) {
    // "known_email": the website showed an address that one of your other companies has, so it is not in the results.
    const added = company.is_finding && company.search_id === searchId && company.read_problem !== "known_email";
    return added ? "Added to your results" : "You already have this company.";
  }
  return website ? "The website is not added yet. Press Find social pages again." : "No website found. Open the page yourself.";
}

export async function loadProfiles(db: SupabaseClient, workspaceId: string, searchId: string): Promise<ProfilesView> {
  const [found, job] = await Promise.all([
    db
      .from("social_profiles")
      .select(`id, network, profile_url, handle, name, about, email, phone, website,
        company:companies!social_profiles_company_same_ws(id, domain, status, is_finding, search_id, read_problem)`)
      .eq("workspace_id", workspaceId)
      .eq("search_id", searchId)
      .order("found_at", { ascending: false })
      .order("id")
      .limit(mostShown)
      .returns<Row[]>(),
    db
      .from("jobs")
      .select("status, attempts, last_error")
      .eq("workspace_id", workspaceId)
      .eq("dedupe_key", `find_profiles:${searchId}`)
      .maybeSingle<JobRow>(),
  ]);
  if (found.error || job.error) throw new Error("Could not load the social pages.");
  const status = job.data?.status;
  const working = status === "waiting" || status === "running";
  return {
    profiles: found.data
      .filter(({ company }) => company?.status !== "stopped")
      .toSorted((a, b) => Number(b.company !== null) - Number(a.company !== null) || a.name.localeCompare(b.name))
      .map(({ company, ...profile }) => ({
        ...profile,
        website: profile.website ?? company?.domain ?? null,
        state: stateOf({ website: profile.website, company }, searchId),
      })),
    working,
    hasRun: status === "done" || status === "failed",
    problem: status === "failed" || (working && job.data?.attempts && job.data.last_error) ? plainError(job.data!.last_error) : null,
  };
}
