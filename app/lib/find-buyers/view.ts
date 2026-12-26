import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ProductRecord } from "@/lib/ai/product";
import { plainError } from "@/lib/jobs/queue";
import type { BusinessJudgement } from "./business-kinds";
import { goodScore, notRefused, placeInText, ruleFor, type CountryRules, type OfferProduct } from "./choices";
import type { SearchCounts } from "./run-search";

export type SavedSearch = {
  id: string;
  buyer_type: string;
  country: string;
  size: string;
  specialty: string | null;
  product_id: string | null;
  product_text: string;
  repeat_daily: boolean;
  last_run_at: string | null;
  last_result: SearchCounts | null;
  product: { name: string } | null;
};

export type FoundContact = {
  id: string;
  full_name: string | null;
  role: string | null;
  email: string | null;
  phone: string | null;
  social_url: string | null;
};
type CompanyRow = {
  id: string;
  name: string;
  domain: string;
  country: string | null;
  fit_score: number | null;
  fit_reason: string | null;
  read_problem: string | null;
  business_kind: BusinessJudgement["kind"] | null;
  could_buy: BusinessJudgement["could_buy"] | null;
  business_evidence: string | null;
  buy_signals: BusinessJudgement["signals"];
  is_finding: boolean;
  status: string;
  contacts: FoundContact[];
};
type JobRow = { type: string; status: string; last_error: string | null; attempts: number; company_id: string | null };

export type Finding = {
  id: string;
  name: string;
  domain: string;
  score: number | null;
  reason: string;
  kind: BusinessJudgement["kind"] | null;
  couldBuy: BusinessJudgement["could_buy"] | null;
  evidence: string | null;
  signals: BusinessJudgement["signals"];
  found: string;
  contacts: FoundContact[];
  countryNote: string | null;
  saved: boolean;
};
export type SearchView = {
  search: SavedSearch;
  title: string;
  counts: SearchCounts | null;
  working: boolean;
  progress: { read: number; total: number };
  searchError: string | null;
  waitingNote: string | null;
  otherErrors: string[];
  /** Buyers, and companies that are not judged yet. */
  findings: Finding[];
  notBuyers: Finding[];
  notBuyersCount: number;
  hiddenCount: number;
  goodToSave: number;
};

export const mostShown = 200;

const readProblems: Record<string, string> = {
  robots: "This website asks programs not to read it. Open it yourself.",
  refused: "The website did not let the app read it. Open it yourself.",
  not_found: "The website has no page to read.",
  unreachable: "The website could not be opened.",
  timeout: "The website took too long to open.",
  busy: "The website was too busy to read.",
  no_text: "The website has too little text to read. Open it yourself.",
};

const searchColumns = `id, buyer_type, country, size, specialty, product_id, product_text, repeat_daily, last_run_at, last_result,
  product:products!searches_product_id_fkey(name)`;

export type SavedProduct = OfferProduct & Pick<ProductRecord, "category">;

export async function listProducts(db: SupabaseClient, workspaceId: string): Promise<SavedProduct[]> {
  const { data, error } = await db
    .from("products")
    .select("id, name, category, is_active, certificate_needed, certificate_path")
    .eq("workspace_id", workspaceId)
    .eq("is_active", true)
    .order("created_at")
    .returns<SavedProduct[]>();
  if (error) throw new Error("Could not load the products.");
  return data;
}

export async function listSearches(db: SupabaseClient, workspaceId: string): Promise<SavedSearch[]> {
  const { data, error } = await db
    .from("searches")
    .select(searchColumns)
    .eq("workspace_id", workspaceId)
    .order("last_run_at", { ascending: false, nullsFirst: true })
    .order("created_at", { ascending: false })
    .limit(20)
    .returns<SavedSearch[]>();
  if (error) throw new Error("Could not load your searches.");
  return data;
}

export function foundText(contacts: Pick<FoundContact, "full_name" | "email" | "phone">[]): string {
  const parts = [
    contacts.some(({ full_name }) => full_name) && "name",
    contacts.some(({ email }) => email) && "email",
    contacts.some(({ phone }) => phone) && "phone",
  ].filter((part) => part !== false);
  if (parts.length === 0) return "No contact details";
  const text = parts.join(", ");
  return `${text[0].toUpperCase()}${text.slice(1)}${parts.length === 1 ? " only" : ""}`;
}

export function countryNote(country: string | null, rules: CountryRules): string | null {
  const rule = ruleFor(rules, country);
  if (rule === "allowed") return null;
  if (rule === "blocked") return `Email is blocked in ${placeInText(country!)}. You can save it, but the app never writes to it.`;
  return country
    ? `Confirm permission before you email ${placeInText(country)}.`
    : "The country is not clear. Email waits until you check it.";
}

function describe(company: CompanyRow, failed: string | undefined, rules: CountryRules): Finding {
  const unread = company.fit_score === null;
  const problem = company.read_problem ? (readProblems[company.read_problem] ?? "The website could not be read.") : failed;
  return {
    id: company.id,
    name: company.name,
    domain: company.domain,
    score: company.fit_score,
    reason: company.fit_reason ?? problem ?? "The app is reading this website.",
    kind: company.business_kind,
    couldBuy: company.could_buy,
    evidence: company.business_evidence,
    signals: company.buy_signals,
    found: unread && company.contacts.length === 0 ? "" : foundText(company.contacts),
    contacts: company.contacts,
    countryNote: unread ? null : countryNote(company.country, rules),
    saved: !company.is_finding,
  };
}

export async function loadSearchView(
  db: SupabaseClient,
  workspaceId: string,
  search: SavedSearch,
  rules: CountryRules,
): Promise<SearchView> {
  const companies = () =>
    db
      .from("companies")
      .select("id, name, domain, country, fit_score, fit_reason, read_problem, business_kind, could_buy, business_evidence, buy_signals, is_finding, status, contacts!contacts_company_id_fkey(id, full_name, role, email, phone, social_url)", { count: "exact" })
      .eq("workspace_id", workspaceId)
      .eq("search_id", search.id)
      .or("read_problem.is.null,read_problem.neq.known_email")
      // A company that was stopped or contacted never comes back as a new result.
      .or("status.eq.new,and(is_finding.eq.false,status.neq.stopped)");
  const best = (ask: ReturnType<typeof companies>) =>
    ask.order("fit_score", { ascending: false, nullsFirst: false }).order("name").order("id").limit(mostShown).returns<CompanyRow[]>();
  const [shown, refused, unread, good, jobs] = await Promise.all([
    best(companies().or(notRefused)),
    best(companies().eq("could_buy", "no")),
    companies().is("fit_score", null).is("read_problem", null).limit(1),
    db
      .from("companies")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("search_id", search.id)
      .eq("is_finding", true)
      .eq("status", "new")
      .gte("fit_score", goodScore)
      .or(notRefused),
    db
      .from("jobs")
      .select("type, status, last_error, attempts, company_id:payload->>company_id")
      .eq("workspace_id", workspaceId)
      .eq("payload->>search_id", search.id)
      .in("status", ["waiting", "running", "failed"])
      .limit(1000)
      .returns<JobRow[]>(),
  ]);
  if (shown.error || refused.error || unread.error || good.error || jobs.error) throw new Error("Could not load the results.");

  const failed = jobs.data.filter(({ status }) => status === "failed");
  const active = jobs.data.filter(({ status }) => status !== "failed");
  const failedOf = new Map(failed.filter(({ company_id }) => company_id).map((job) => [job.company_id!, plainError(job.last_error)]));
  const runFailed = failed.find(({ type }) => type === "run_search");
  const retrying = active.find(({ type, attempts, last_error }) => type === "run_search" && attempts > 0 && last_error);
  const total = shown.count ?? shown.data.length;
  const notBuyersCount = refused.count ?? refused.data.length;
  const all = total + notBuyersCount;
  const who = search.buyer_type.toLowerCase();

  return {
    search,
    title: `${total} ${total === 1 ? who.replace(/s$/, "") : who} found in ${placeInText(search.country)}`,
    counts: search.last_result,
    working: active.length > 0,
    progress: { read: all - Math.max((unread.count ?? 0) - failedOf.size, 0), total: all },
    searchError: runFailed ? plainError(runFailed.last_error) : null,
    waitingNote: retrying ? plainError(retrying.last_error) : null,
    otherErrors: [...new Set(failedOf.values())].slice(0, 3),
    findings: shown.data.map((company) => describe(company, failedOf.get(company.id), rules)),
    notBuyers: refused.data.map((company) => describe(company, undefined, rules)),
    notBuyersCount,
    hiddenCount: Math.max(total - shown.data.length, 0),
    goodToSave: good.count ?? 0,
  };
}
