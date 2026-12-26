"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { buyerTypes, businessSizes, goodScore, medicalSpecialties, notRefused } from "@/lib/find-buyers/choices";
import { loadOfferable } from "@/lib/find-buyers/load";
import { longestTyped } from "@/lib/find-buyers/typed-product";
import { planProfiles } from "@/lib/find-profiles";
import { enqueue, work, type JobType } from "@/lib/jobs";
import { jobHandlers } from "@/lib/jobs/register";
import { isCountry } from "@/lib/leads/countries";
import { buildSearchPhrases, cleanProduct } from "@/lib/search";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireWorkspace } from "@/lib/workspace";

export type FindState = { error?: string; done?: string };

const page = "/find-buyers";
const notSaved = "This could not be saved. Wait a minute and try again.";
const findingWork: JobType[] = ["run_search", "find_profiles", "read_website", "score_company", "write_draft"];
const id = z.uuid();

const choices = z.object({
  who: z.enum(buyerTypes, "Choose who buys from you."),
  where: z.string().refine(isCountry, "Choose where they are."),
  size: z.enum(businessSizes.map(({ value }) => value), "Choose how big their business should be.").default("small"),
  typed: z.string().trim().max(longestTyped, `Use ${longestTyped} letters or fewer for the product name.`).default(""),
  offer: z.union([z.uuid(), z.literal("")], "Choose what you will offer.").default(""),
  specialty: z.enum(medicalSpecialties, "Choose a medical specialty.").default(medicalSpecialties[0]),
});

// Work starts at once and goes on after the answer. What is left over is done by the worker.
function startWork(workspaceId: string) {
  after(async () => {
    try {
      await work(createAdminClient(), { handlers: jobHandlers, workspaceId, types: findingWork });
    } catch {
      console.error("The work after a search stopped early. The worker goes on with it.");
    }
  });
}

export async function startSearch(_previous: FindState, form: FormData): Promise<FindState> {
  const { supabase, workspace } = await requireWorkspace();
  const parsed = choices.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { who, where, size, offer, typed, specialty: specialtyField } = parsed.data;
  const repeat_daily = form.get("repeat") === "on";
  const specialty = who === "Medical suppliers" && specialtyField !== medicalSpecialties[0] ? specialtyField : null;

  if (!offer && !typed) return { error: "Choose what you will offer, or type a product name." };
  const [product] = offer ? await loadOfferable(supabase, workspace.id, offer) : [];
  if (offer && !product) return { error: "This product cannot be offered. It is hidden or needs its certificate first." };
  let product_text = "";
  let query: string;
  try {
    if (typed) product_text = cleanProduct(typed);
    query = buildSearchPhrases({ buyerType: who, country: where, product: product_text || product.name, size, specialty: specialty ?? undefined }).join("\n");
  } catch {
    return {
      error: typed
        ? "This product name cannot be searched. Type it with letters, such as velour tracksuit."
        : "This product name cannot be searched. Give the product a clear name in Products.",
    };
  }

  const search = { workspace_id: workspace.id, buyer_type: who, country: where, size, specialty, product_id: offer || null, product_text, query, repeat_daily };
  const saved = await saveSearch(supabase, search);
  if (saved.error) return { error: notSaved };

  try {
    await enqueue(
      createAdminClient(),
      workspace.id,
      [{ type: "run_search", payload: { search_id: saved.data.id }, dedupe_key: `run_search:${saved.data.id}` }],
      ["done", "failed"],
    );
    // Searching by hand also looks for the buyers' public social pages. Daily repeats do not, to save searches.
    await planProfiles(createAdminClient(), workspace.id, saved.data.id);
  } catch {
    return { error: "The search could not start. Wait a minute and try again." };
  }
  startWork(workspace.id);
  revalidatePath(page);
  redirect(`${page}?search=${saved.data.id}`);
}

type NewSearch = {
  workspace_id: string; buyer_type: string; country: string; size: string; specialty: string | null; product_id: string | null;
  product_text: string; query: string; repeat_daily: boolean;
};

/**
 * The same choices use the same search again. The database cannot compare an empty product or an unset specialty,
 * so those are looked up by hand whenever either one is missing.
 */
async function saveSearch(supabase: Awaited<ReturnType<typeof requireWorkspace>>["supabase"], search: NewSearch) {
  const searches = supabase.from("searches");
  if (search.product_id && search.specialty) {
    return searches
      .upsert(search, { onConflict: "workspace_id,buyer_type,country,product_id,product_text,size,specialty" })
      .select("id")
      .single<{ id: string }>();
  }
  const { workspace_id, buyer_type, country, size, product_id, product_text, specialty } = search;
  let findKnown = searches.select("id").match({ workspace_id, buyer_type, country, size, product_text });
  findKnown = product_id ? findKnown.eq("product_id", product_id) : findKnown.is("product_id", null);
  findKnown = specialty ? findKnown.eq("specialty", specialty) : findKnown.is("specialty", null);
  const known = await findKnown.order("created_at").limit(1).maybeSingle<{ id: string }>();
  if (known.error) return known;
  const { query, repeat_daily } = search;
  const save = known.data
    ? supabase.from("searches").update({ query, repeat_daily }).eq("workspace_id", workspace_id).eq("id", known.data.id)
    : supabase.from("searches").insert(search);
  return save.select("id").single<{ id: string }>();
}

async function saveLeads(pick: { company: string } | { search: string }): Promise<FindState> {
  const { supabase, workspace } = await requireWorkspace();
  let ask = supabase.from("companies").update({ is_finding: false }).eq("workspace_id", workspace.id).eq("is_finding", true).eq("status", "new");
  ask = "company" in pick ? ask.eq("id", pick.company) : ask.eq("search_id", pick.search).gte("fit_score", goodScore).or(notRefused);
  const { data, error } = await ask.select("id");
  if (error) return { error: notSaved };
  revalidatePath(page);
  revalidatePath("/leads");
  if (data.length === 0) return { done: "Nothing new to save." };

  const ids = data.map((company) => company.id as string);
  let drafts = 0;
  try {
    await Promise.all(ids.map((companyId) => logActivity({ workspaceId: workspace.id, companyId, action: "Saved from Find buyers" })));
    const planned = await createAdminClient().rpc("enqueue_drafts", { p_workspace: workspace.id, p_companies: ids });
    if (planned.error) throw planned.error;
    drafts = planned.data as number;
    if (drafts > 0) startWork(workspace.id);
  } catch {
    console.error("Leads were saved, but the history or the first messages could not be planned yet.");
  }
  const count = `${ids.length} ${ids.length === 1 ? "company is" : "companies are"} now in Leads.`;
  if (drafts > 0) return { done: `${count} The app is writing ${drafts === 1 ? "a first message" : `${drafts} first messages`} for you to check.` };
  return { done: workspace.sender_name?.trim() ? count : `${count} Add your sender name in Settings, so the app can write first messages.` };
}

export async function saveOne(companyId: string): Promise<FindState> {
  return id.safeParse(companyId).success ? saveLeads({ company: companyId }) : { error: notSaved };
}

export async function saveGood(searchId: string): Promise<FindState> {
  return id.safeParse(searchId).success ? saveLeads({ search: searchId }) : { error: notSaved };
}

export async function setRepeat(searchId: string, repeat: boolean): Promise<FindState> {
  const { supabase, workspace } = await requireWorkspace();
  if (!id.safeParse(searchId).success) return { error: notSaved };
  const { data, error } = await supabase
    .from("searches")
    .update({ repeat_daily: repeat === true })
    .eq("workspace_id", workspace.id)
    .eq("id", searchId)
    .select("id");
  if (error || data.length === 0) return { error: notSaved };
  revalidatePath(page);
  return { done: repeat ? "This search runs every morning at 9:00, Pakistan time." : "This search does not repeat any more." };
}
