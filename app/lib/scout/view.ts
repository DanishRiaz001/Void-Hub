import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { notRefused } from "@/lib/find-buyers/choices";
import { loadCountryRules, loadOfferable } from "@/lib/find-buyers/load";
import { pakistanDay } from "@/lib/jobs/schedule";
import { fakesAreOn } from "@/lib/search/use-fakes";
import { findGaps, type Gap } from "./gaps";
import { loadPastSearches, loadSettings, loadUsed, type ScoutResult } from "./state";

const mostFinds = 50;
const quietForMs = 2 * 60 * 60 * 1000;

type FindRow = {
  company_id: string;
  source: "web_search" | "certificate";
  first_seen: string;
  reason: string;
  company: {
    name: string;
    domain: string;
    fit_score: number | null;
    read_problem: string | null;
    is_finding: boolean;
    status: string;
    search_id: string | null;
  };
};

export type NewBusiness = {
  id: string;
  name: string;
  domain: string;
  source: string;
  reason: string;
  firstSeen: string;
  score: number | null;
  scoreText: string;
  link: { href: string; label: string } | null;
};

export type ScoutView = {
  isOn: boolean;
  allowance: number;
  used: number;
  resting: boolean;
  lastRunAt: string | null;
  last: ScoutResult | null;
  /** The scout is on, but nothing has started it for a while. */
  asleep: boolean;
  working: boolean;
  hasProducts: boolean;
  gaps: Gap[];
  finds: NewBusiness[];
  moreFinds: number;
  practice: boolean;
};

const sourceNames = { web_search: "Web search", certificate: "New web address" };

function describe({ company_id, source, first_seen, reason, company }: FindRow): NewBusiness {
  const { name, domain, fit_score, read_problem, is_finding, search_id } = company;
  const search = search_id ? { href: `/find-buyers?search=${search_id}`, label: "Open its search" } : null;
  return {
    id: company_id,
    name,
    domain,
    source: sourceNames[source],
    reason,
    firstSeen: first_seen,
    score: fit_score,
    scoreText: fit_score !== null ? "of 10" : read_problem ? "Not read" : "No score yet",
    link: is_finding ? search : { href: `/leads/${company_id}`, label: "Open the lead" },
  };
}

export async function loadScoutView(db: SupabaseClient, workspaceId: string, now = new Date()): Promise<ScoutView> {
  const [settings, used, products, rules, searches, finds, jobs] = await Promise.all([
    loadSettings(db, workspaceId),
    loadUsed(db, workspaceId, pakistanDay(now)),
    loadOfferable(db, workspaceId),
    loadCountryRules(db),
    loadPastSearches(db, workspaceId),
    db
      .from("scout_finds")
      .select(
        `company_id, source, first_seen, reason,
         company:companies!scout_finds_company_same_ws!inner(name, domain, fit_score, read_problem, is_finding, status, search_id)`,
        { count: "exact" },
      )
      .eq("workspace_id", workspaceId)
      .neq("company.status", "stopped")
      .or(notRefused, { referencedTable: "company" })
      .order("first_seen", { ascending: false })
      .order("company_id")
      .limit(mostFinds)
      .returns<FindRow[]>(),
    db
      .from("jobs")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("type", "scout")
      .in("status", ["waiting", "running"])
      .lte("run_after", now.toISOString())
      .limit(1),
  ]);
  if (finds.error || jobs.error) throw new Error("Could not load the scout.");

  const resting = used >= settings.daily_searches;
  const working = jobs.data.length > 0;
  const lastRunAt = settings.last_run_at;
  return {
    isOn: settings.is_on,
    allowance: settings.daily_searches,
    used,
    resting,
    lastRunAt,
    last: settings.last_result,
    asleep: settings.is_on && !working && (!lastRunAt || now.getTime() - Date.parse(lastRunAt) > quietForMs),
    working,
    hasProducts: products.length > 0,
    gaps: findGaps({ products, rules, searches, now }),
    finds: finds.data.map(describe),
    moreFinds: Math.max((finds.count ?? 0) - finds.data.length, 0),
    practice: fakesAreOn(),
  };
}
