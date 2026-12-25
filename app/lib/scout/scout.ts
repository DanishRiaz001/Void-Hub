import { getAiProvider } from "@/lib/ai";
import type { CountryRules } from "@/lib/find-buyers/choices";
import { loadCountryRules, loadOfferable } from "@/lib/find-buyers/load";
import { searchProblem, withAi } from "@/lib/find-buyers/problems";
import { enqueue } from "@/lib/jobs/queue";
import { pakistanDay, pakistanHour } from "@/lib/jobs/schedule";
import { JobInterrupted, JobProblem, type AdminClient, type JobHandler } from "@/lib/jobs/types";
import { getSearchProvider, SearchError, type SearchProvider } from "@/lib/search";
import { businessesIn, mayBeBusiness, nextFreshSearch, type Find } from "./fresh";
import { findGaps, type Gap, type ScoutProduct } from "./gaps";
import { getNewSiteSource, NewSitesError, newSiteWords } from "./new-sites";
import { loadPastSearches, loadSettings, loadUsed, type ScoutResult, type ScoutSettings } from "./state";

const mostUnread = 60;
export const newBusinesses = "New businesses";
/** For new web addresses the country is not known, so email waits until the owner checks it. */
export const anyCountry = "ZZ";

type Looked = { word_turn: number; phrase_turn: number; last_result: ScoutResult };
type Desk = { db: AdminClient; workspaceId: string; day: string };

async function countUnread({ db, workspaceId }: Desk): Promise<number> {
  const { count, error } = await db
    .from("jobs")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .in("type", ["read_website", "score_company"])
    .in("status", ["waiting", "running"]);
  if (error) throw new Error("Could not count the websites that wait.");
  return count ?? 0;
}

async function takeSearches({ db, workspaceId, day }: Desk, count: number): Promise<boolean> {
  const { data, error } = await db.rpc("take_scout_searches", { p_workspace: workspaceId, p_day: day, p_count: count });
  if (error) throw new Error("Could not count the searches.");
  return data === true;
}

type SearchRow = { buyer_type: string; country: string; product_id: string; query: string };

/** Looks first and adds after, so it does not depend on which columns make a search unique. A product that the owner typed stays apart. */
async function findOrAddSearch({ db, workspaceId }: Desk, row: SearchRow, anyProduct = false): Promise<string> {
  const look = async () => {
    let ask = db.from("searches").select("id").eq("workspace_id", workspaceId).eq("buyer_type", row.buyer_type).eq("country", row.country).eq("product_text", "");
    if (!anyProduct) ask = ask.eq("product_id", row.product_id);
    const { data, error } = await ask.order("created_at").limit(1).returns<{ id: string }[]>();
    if (error) throw new Error("Could not load the search.");
    return data[0]?.id;
  };
  const existing = await look();
  if (existing) return existing;
  const added = await db.from("searches").insert({ workspace_id: workspaceId, ...row }).select("id").single<{ id: string }>();
  if (!added.error) return added.data.id;
  const other = added.error.code === "23505" ? await look() : undefined;
  if (!other) throw new Error("Could not save the search.");
  return other;
}

async function saveFinds(desk: Desk, finds: Find[], country: string, product: ScoutProduct, query: string): Promise<number> {
  if (finds.length === 0) return 0;
  const { db, workspaceId } = desk;
  const search = await findOrAddSearch(desk, { buyer_type: newBusinesses, country, product_id: product.id, query }, true);
  const saved = await db.rpc("save_scout_finds", { p_workspace: workspaceId, p_search: search, p_finds: finds });
  if (saved.error) throw new Error("Could not save the new businesses.");
  const added = saved.data as number;
  const last_result = { results: finds.length, known: finds.length - added, added, problem: null };
  const noted = await db
    .from("searches")
    .update({ query, last_result, last_run_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .eq("id", search);
  if (noted.error) throw new Error("Could not save the search.");
  return added;
}

const howMany = (count: number) =>
  count === 0 ? "Nothing new was found." : `${count} new ${count === 1 ? "business was" : "businesses were"} added.`;

async function lookAtNewAddresses(desk: Desk, turn: number, product: ScoutProduct, rules: CountryRules, now: Date, signal: AbortSignal) {
  const word = newSiteWords[turn % newSiteWords.length];
  const why = `Looked for new web addresses with the word "${word}".`;
  try {
    const sites = await getNewSiteSource().find(word, { now, signal });
    const finds = sites
      .filter(({ domain }) => mayBeBusiness(domain, rules))
      .map(({ domain, firstSeen }): Find => ({
        domain,
        name: domain,
        source_url: `https://${domain}`,
        source: "certificate",
        first_seen: firstSeen.toISOString(),
        reason: "Its web address got its first public certificate in the last 14 days.",
      }));
    return `${why} ${howMany(await saveFinds(desk, finds, anyCountry, product, `New web addresses: ${word}`))}`;
  } catch (error) {
    if (signal.aborted) throw new JobInterrupted();
    if (!(error instanceof NewSitesError)) throw error;
    console.warn(`The list of new web addresses could not be used: ${error.message}.`);
    return `${why} The public list did not answer. The scout tries again next time.`;
  }
}

async function searchFreshPages(desk: Desk, provider: SearchProvider, turn: number, products: ScoutProduct[], rules: CountryRules, now: Date, signal: AbortSignal) {
  const next = nextFreshSearch(turn, products, rules);
  if (!next || !(await takeSearches(desk, 1))) return null;
  const { phrase, country } = next;
  const finds = businessesIn(await provider.search({ phrase, country, freshness: "week", signal }), rules, now);
  return `Searched pages from the last week for: ${phrase}. ${howMany(await saveFinds(desk, finds, country, products[0], phrase))}`;
}

async function startGapSearch(desk: Desk, gap: Gap | undefined): Promise<string> {
  if (!gap) return "There is no gap left now. Every useful search was done a short time ago.";
  if (!(await takeSearches(desk, gap.phrases.length))) {
    return `A full search needs ${gap.phrases.length} searches, and fewer are left today.`;
  }
  const { db, workspaceId } = desk;
  const { buyerType, country, product } = gap;
  const search =
    gap.searchId ?? (await findOrAddSearch(desk, { buyer_type: buyerType, country, product_id: product.id, query: gap.phrases.join("\n") }));
  await enqueue(
    db,
    workspaceId,
    [{ type: "run_search", payload: { search_id: search }, dedupe_key: `run_search:${search}` }],
    ["done", "failed"],
  );
  return `Started a search. ${gap.reason}`;
}

async function look(desk: Desk, settings: ScoutSettings, now: Date, signal: AbortSignal): Promise<Looked | null> {
  const { db, workspaceId, day } = desk;
  const used = await loadUsed(db, workspaceId, day);
  if (used >= settings.daily_searches) return null;

  const did: string[] = [];
  const turns = { word_turn: settings.word_turn, phrase_turn: settings.phrase_turn };
  const answer = (problem: string | null = null) => ({ ...turns, last_result: { at: now.toISOString(), did, problem } });

  const products = await loadOfferable(db, workspaceId);
  if (products.length === 0) return answer("There is no product to offer. Add a product or its certificate first.");
  if ((await countUnread(desk)) >= mostUnread) {
    did.push("Many websites still wait to be read, so nothing new was added this time.");
    return answer();
  }

  try {
    // Asked first, so that no search is spent when nobody can read or score what it finds.
    await withAi(async () => getAiProvider());
    const rules = await loadCountryRules(db);

    did.push(await lookAtNewAddresses(desk, turns.word_turn++, products[0], rules, now, signal));

    // The searches are spread over the day, so that the scout is awake in the evening too.
    if (used >= (settings.daily_searches * (pakistanHour(now) + 1)) / 24) {
      did.push("Web searches are spread over the day, so the next one comes later today.");
      return answer();
    }
    const provider = getSearchProvider();
    const fresh = await searchFreshPages(desk, provider, turns.phrase_turn++, products, rules, now, signal);
    if (fresh) did.push(fresh);

    const [gap] = findGaps({ products, rules, searches: await loadPastSearches(db, workspaceId), now }, 1);
    did.push(await startGapSearch(desk, gap));
    return answer();
  } catch (error) {
    const known = error instanceof SearchError ? searchProblem(error) : error;
    if (!(known instanceof JobProblem)) throw known;
    return answer(known.message);
  }
}

/** One small look: new web addresses, one search for new pages, and one search that nobody did yet. It never writes to anybody. */
export const scoutJob: JobHandler<"scout"> = async (job, { db, signal }) => {
  const now = new Date();
  const desk = { db, workspaceId: job.workspace_id, day: pakistanDay(now) };
  const settings = await loadSettings(db, job.workspace_id);
  if (!settings.is_on) return;
  const { error } = await db
    .from("scout_settings")
    .update({ ...(await look(desk, settings, now, signal)), last_run_at: now.toISOString() })
    .eq("workspace_id", desk.workspaceId);
  if (error) throw new Error("Could not save what the scout did.");
};
