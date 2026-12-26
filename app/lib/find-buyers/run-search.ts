import { allPages } from "@/lib/import/all-pages";
import { JobProblem, type AdminClient, type JobHandler } from "@/lib/jobs/types";
import { findCompanies, getSearchProvider, SearchError, type CompanySearch } from "@/lib/search";
import { firstName } from "./first-name";
import { loadOfferable } from "./load";
import { searchProblem } from "./problems";

export type SearchCounts = { results: number; known: number; added: number; problem: string | null };

async function knownDomains(db: AdminClient, workspaceId: string): Promise<string[]> {
  const page = <Key extends string>(table: string, key: Key) =>
    allPages<Record<Key, string>, Key>(key, async (after) => {
      let ask = db.from(table).select(key).eq("workspace_id", workspaceId).order(key).limit(1000);
      if (after !== null) ask = ask.gt(key, after);
      const { data, error } = await ask;
      if (error) throw new Error("Could not load the companies you already know.");
      return data as unknown as Record<Key, string>[];
    });
  const [companies, blocked] = await Promise.all([page("companies", "domain"), page("suppressions", "email")]);
  return [...companies.map(({ domain }) => domain), ...blocked.map(({ email }) => email.split("@")[1])];
}

function stoppedEarly(problem: SearchError | null): string | null {
  if (!problem) return null;
  const known = searchProblem(problem);
  const reason = known instanceof JobProblem && !known.retry ? known.message : "Search again later to find more.";
  return `The search stopped early, so some companies may be missing. ${reason}`;
}

async function searchTheWeb(
  choices: { buyerType: string; country: string; product: string; size: "small" | "any"; specialty?: string },
  known: string[],
  signal: AbortSignal,
) {
  try {
    return await findCompanies(getSearchProvider(), choices, known, { signal });
  } catch (error) {
    throw error instanceof SearchError ? searchProblem(error) : error;
  }
}

export const runSearchJob: JobHandler<"run_search"> = async (job, { db, signal }) => {
  const workspaceId = job.workspace_id;
  const { data: search, error } = await db
    .from("searches")
    .select("id, buyer_type, country, size, specialty, product_id, product_text")
    .eq("workspace_id", workspaceId)
    .eq("id", job.payload.search_id)
    .maybeSingle<{
      id: string; buyer_type: string; country: string; size: "small" | "any"; specialty: string | null; product_id: string | null;
      product_text: string;
    }>();
  if (error) throw new Error("Could not load the search.");
  if (!search) return;

  const started = await db.from("searches").update({ last_run_at: new Date().toISOString() }).eq("workspace_id", workspaceId).eq("id", search.id);
  if (started.error) throw new Error("Could not save the search.");

  const [product] = search.product_id ? await loadOfferable(db, workspaceId, search.product_id) : [];
  // Looking for buyers is always fine. Only an offer needs a product that may be offered.
  const wanted = search.product_text || product?.name;
  if (!wanted) {
    throw new JobProblem("This product cannot be offered now. Open Products and check that it is shown and has its certificate.", { retry: false });
  }

  const known = await knownDomains(db, workspaceId);
  const found: CompanySearch = await searchTheWeb(
    { buyerType: search.buyer_type, country: search.country, product: wanted, size: search.size, specialty: search.specialty ?? undefined },
    known,
    signal,
  );

  let added = 0;
  if (found.companies.length > 0) {
    const saved = await db
      .from("companies")
      .upsert(
        found.companies.map(({ domain, title, sourceUrl }) => ({
          workspace_id: workspaceId,
          search_id: search.id,
          name: firstName(title, domain, sourceUrl),
          domain,
          source_url: sourceUrl,
          is_finding: true,
        })),
        { onConflict: "workspace_id,domain", ignoreDuplicates: true },
      )
      .select("id");
    if (saved.error) throw new Error("Could not save the companies.");
    added = saved.data.length;
  }

  const alreadyKnown = found.counts.known + found.companies.length - added;
  const last_result: SearchCounts = { results: added + alreadyKnown, known: alreadyKnown, added, problem: stoppedEarly(found.problem) };
  const result = await db.from("searches").update({ last_result }).eq("workspace_id", workspaceId).eq("id", search.id);
  if (result.error) throw new Error("Could not save the search.");

  // This also picks up companies from a run that stopped before their reading was planned.
  const planned = await db.rpc("continue_search", { p_workspace: workspaceId, p_search: search.id });
  if (planned.error) throw new Error("Could not plan the reading of the websites.");
};
