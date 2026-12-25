import { loadOfferable } from "@/lib/find-buyers/load";
import { searchProblem } from "@/lib/find-buyers/problems";
import { JobInterrupted, JobProblem, type AdminClient, type JobHandler } from "@/lib/jobs/types";
import { getSearchProvider, SearchError, type SearchProvider } from "@/lib/search";
import { matchSite } from "./match-site";
import { maxWebsiteSearches, productWords, profilePhrases, websitePhrase } from "./phrases";
import { rankProfile, readProfile, type FoundProfile } from "./read-profile";
import { linkCompanies, linkKnownPages, stoppedAmong } from "./save-companies";

type SearchRow = { id: string; buyer_type: string; country: string; product_id: string | null; product_text: string | null };
type Scene = { db: AdminClient; workspaceId: string; search: SearchRow; product: string; provider: SearchProvider; signal: AbortSignal };

async function searchProfiles({ provider, search, product, signal }: Scene) {
  const found = new Map<string, FoundProfile>();
  let problem: SearchError | null = null;
  let answered = false;
  for (const { phrase } of profilePhrases({ buyerType: search.buyer_type, country: search.country, product })) {
    try {
      const results = await provider.search({ phrase, country: search.country, signal });
      answered = true;
      for (const result of results) {
        const profile = readProfile(result, search.country);
        if (profile && !found.has(profile.url)) found.set(profile.url, profile);
      }
    } catch (error) {
      if (!(error instanceof SearchError)) throw error;
      if (!answered || error.code === "stopped") throw searchProblem(error);
      problem = error;
      break;
    }
  }
  return { profiles: [...found.values()], problem };
}

async function saveProfiles({ db, workspaceId, search }: Scene, profiles: FoundProfile[]) {
  const stopped = await stoppedAmong(db, workspaceId, profiles.flatMap(({ everyEmail }) => everyEmail));
  const fresh = profiles.filter(({ everyEmail }) => !everyEmail.some((email) => stopped.has(email)));
  if (fresh.length === 0) return;
  const { error } = await db.from("social_profiles").upsert(
    fresh.map(({ network, url, handle, name, about, email, phone, website }) => ({
      workspace_id: workspaceId, search_id: search.id, network, profile_url: url, handle, name, about, email, phone, website,
    })),
    { onConflict: "workspace_id,profile_url", ignoreDuplicates: true },
  );
  if (error) throw new Error("Could not save the social pages.");
}

/** One extra search for each of the best pages that show no website. */
async function searchWebsites({ db, workspaceId, search, product, provider, signal }: Scene): Promise<SearchError | null> {
  const { data, error } = await db
    .from("social_profiles")
    .select("id, name, handle, about")
    .eq("workspace_id", workspaceId)
    .eq("search_id", search.id)
    .is("company_id", null)
    .is("website", null)
    .is("looked_up_at", null)
    .order("found_at")
    .order("id")
    .limit(500)
    .returns<{ id: string; name: string; handle: string; about: string }[]>();
  if (error) throw new Error("Could not load the social pages.");

  const best = data.toSorted((a, b) => rankProfile(b, product) - rankProfile(a, product)).slice(0, maxWebsiteSearches);
  for (const profile of best) {
    let website: string | null = null;
    try {
      const results = await provider.search({ phrase: websitePhrase(profile.name, search.country), country: search.country, signal });
      for (const { url, title, description } of results) {
        website ??= matchSite(url, profile, search.country, `${title}\n${description}`);
      }
    } catch (problem) {
      if (!(problem instanceof SearchError)) throw problem;
      if (problem.code === "stopped") throw new JobInterrupted();
      return problem;
    }
    const saved = await db
      .from("social_profiles")
      .update({ website, looked_up_at: new Date().toISOString() })
      .eq("workspace_id", workspaceId)
      .eq("id", profile.id);
    if (saved.error) throw new Error("Could not save the social pages.");
  }
  return null;
}

export const findProfilesJob: JobHandler<"find_profiles"> = async (job, { db, signal }) => {
  const workspaceId = job.workspace_id;
  const { data: search, error } = await db
    .from("searches")
    .select("id, buyer_type, country, product_id, product_text")
    .eq("workspace_id", workspaceId)
    .eq("id", job.payload.search_id)
    .maybeSingle<SearchRow>();
  if (error) throw new Error("Could not load the search.");
  if (!search) return;

  const [product] = search.product_id ? await loadOfferable(db, workspaceId, search.product_id) : [];
  if (search.product_id && !product) {
    throw new JobProblem("This product cannot be offered now. Open Products and check that it is shown and has its certificate.", { retry: false });
  }

  let provider: SearchProvider;
  try {
    provider = getSearchProvider();
  } catch (problem) {
    throw problem instanceof SearchError ? searchProblem(problem) : problem;
  }
  const scene: Scene = { db, workspaceId, search, product: productWords({ product: product ?? null, productText: search.product_text }), provider, signal };

  const { profiles, problem } = await searchProfiles(scene);
  await saveProfiles(scene, profiles);
  await linkKnownPages(db, workspaceId, search.id);
  const later = problem ?? (await searchWebsites(scene));
  await linkCompanies(db, workspaceId, search.id);

  const planned = await db.rpc("continue_search", { p_workspace: workspaceId, p_search: search.id });
  if (planned.error) throw new Error("Could not plan the reading of the websites.");

  // What was found is saved. Trying again by itself would spend the same searches again.
  if (later) {
    const known = searchProblem(later);
    const reason = known instanceof JobProblem && !known.retry ? known.message : "Press Find social pages later to find more.";
    throw new JobProblem(`The search for social pages stopped early, so some may be missing. ${reason}`, { retry: false, technical: later.code });
  }
};
