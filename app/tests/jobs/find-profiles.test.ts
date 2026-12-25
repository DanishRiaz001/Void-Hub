import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { asUser, cleanUp, newUser, newWorkspace, one, rows, server } from "../db/helpers";
import { planProfiles } from "@/lib/find-profiles";
import { maxProfileSearches, maxWebsiteSearches } from "@/lib/find-profiles/phrases";
import { loadProfiles } from "@/lib/find-profiles/view";
import { work } from "@/lib/jobs";
import { jobHandlers } from "@/lib/jobs/register";
import { SearchError, type SearchProvider, type SearchResult } from "@/lib/search";

const own = vi.hoisted(() => ({ provider: null as SearchProvider | null }));
vi.mock("@/lib/search", async (original) => {
  const real = await original<typeof import("@/lib/search")>();
  return { ...real, getSearchProvider: () => own.provider ?? real.getSearchProvider() };
});

let user: string;
let workspace: string;
let search: string;
let phrases: string[];

const newSearch = async (extra: { certificate?: boolean; country?: string } = {}) => {
  const product = await one(
    "insert into products (workspace_id, name, category, certificate_needed) values ($1, 'Tracksuits', 'clothing', $2) returning id",
    [workspace, extra.certificate ?? false],
  );
  return (await one(
    "insert into searches (workspace_id, buyer_type, country, product_id, query) values ($1, 'Clothing brands', $2, $3, 'x') returning id",
    [workspace, extra.country ?? "US", product.id],
  )).id as string;
};
/** Answers for phrases that contain a text. Everything else finds nothing. */
const answers = (list: Record<string, SearchResult[] | SearchError>) => {
  own.provider = {
    name: "test",
    async search({ phrase }) {
      phrases.push(phrase);
      const answer = Object.entries(list).find(([part]) => phrase.includes(part))?.[1] ?? [];
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
};
const page = (handle: string, name: string, description = ""): SearchResult => ({
  title: `${name} (@${handle}) • Instagram photos and videos`, url: `https://www.instagram.com/${handle}/`, description: `Clothing brand. ${description}`,
});
const site = (url: string, title: string): SearchResult => ({ title, url, description: "" });
const run = async (types: ("find_profiles" | "read_website" | "score_company")[] = ["find_profiles"]) => {
  await planProfiles(server, workspace, search);
  return work(server, { handlers: jobHandlers, workspaceId: workspace, types });
};
const profiles = () => rows("select * from social_profiles where workspace_id = $1 order by handle", [workspace]);
const companies = () => rows("select * from companies where workspace_id = $1 order by domain", [workspace]);
const job = () => one("select status, last_error from jobs where workspace_id = $1 and type = 'find_profiles'", [workspace]);
const view = () => loadProfiles(server, workspace, search);

beforeEach(async () => {
  own.provider = null;
  phrases = [];
  user = (await newUser()).id;
  workspace = await newWorkspace(user);
  search = await newSearch();
});
afterAll(cleanUp);

test("practice mode: pages with a website become findings that are read and scored", async () => {
  expect(await run(["find_profiles", "read_website", "score_company"])).toMatchObject({ retried: 0, failed: 0 });
  expect((await profiles()).map(({ handle, website }) => [handle, website])).toEqual([
    ["ninth-pier", "ninth-pier.example"],
    ["northlinesupply", "northline-supply.example"],
    ["oliveyardlabel", "olive-yard.example"],
    ["paper.lantern.tees", null],
    ["slowtram", "slow-tram.example"],
  ]);
  const found = await companies();
  expect(found.map(({ domain }) => domain)).toEqual(["ninth-pier.example", "northline-supply.example", "olive-yard.example", "slow-tram.example"]);
  expect(found.every(({ is_finding, search_id, fit_score }) => is_finding && search_id === search && fit_score)).toBe(true);
  expect(found[1].source_url).toBe("https://www.instagram.com/northlinesupply");

  const shown = await view();
  expect(shown).toMatchObject({ working: false, hasRun: true, problem: null });
  expect(shown.profiles.map(({ state }) => state)).toEqual([...Array(4).fill("Added to your results"), "No website found. Open the page yourself."]);
  expect(await rows("select id from contacts where workspace_id = $1 and email = 'hello@paper-lantern.example'", [workspace])).toEqual([]);
});

test("a second run adds nothing twice and does not search again for the same website", async () => {
  answers({ "site:instagram.com": [page("northline", "Northline"), page("lantern.tees", "Lantern Tees")], '"Northline"': [site("https://northline.com/", "Northline")] });
  await run();
  expect(phrases).toHaveLength(maxProfileSearches + 2);
  await run();
  expect(phrases).toHaveLength(2 * maxProfileSearches + 2);
  expect(await profiles()).toHaveLength(2);
  expect(await companies()).toHaveLength(1);
});

test("the number of searches is limited, and the rest gets its turn in the next run", async () => {
  answers({ "site:instagram.com": Array.from({ length: 9 }, (_, at) => page(`lantern${at}.tees`, `Lantern ${at} Tees`)) });
  await run();
  expect(phrases).toHaveLength(maxProfileSearches + maxWebsiteSearches);
  await run();
  expect(phrases).toHaveLength(2 * maxProfileSearches + 9);
  expect(new Set(phrases.filter((phrase) => phrase.includes("official website"))).size).toBe(9);
});

test("a website with only a similar name is not taken", async () => {
  answers({ "site:instagram.com": [page("northline", "Northline")], '"Northline"': [site("https://northline-yachts.com", "Northline Yachts"), site("https://www.etsy.com/shop/northline", "Northline"), site("https://northline.de", "Northline")] });
  await run();
  expect(await companies()).toEqual([]);
  expect((await view()).profiles[0].state).toBe("No website found. Open the page yourself.");
});

test("someone who said stop does not appear again", async () => {
  await rows("insert into suppressions (workspace_id, email) values ($1, 'hello@one-tees.com'), ($1, 'someone@two-tees.com')", [workspace]);
  const stopped = await one("insert into companies (workspace_id, name, domain, status) values ($1, 'Three', 'three-tees.com', 'stopped') returning id", [workspace]);
  const byPage = await one("insert into companies (workspace_id, name, domain, status) values ($1, 'Four', 'four.com', 'stopped') returning id", [workspace]);
  await rows("insert into contacts (workspace_id, company_id, social_url, source_url) values ($1, $2, 'https://instagram.com/Four_Tees/', 'x')", [workspace, byPage.id]);
  answers({ "site:instagram.com": [
    page("one.tees", "One Tees", "hello@one-tees.com"), page("two.tees", "Two Tees", "two-tees.com"),
    page("three.tees", "Three Tees", "three-tees.com"), page("four_tees", "Four Tees"), page("five.tees", "Five Tees", "hi@five-tees.com five-tees.com"),
  ] });
  await run();
  expect((await view()).profiles.map(({ handle }) => handle)).toEqual(["five.tees"]);
  expect((await companies()).map(({ domain }) => domain)).toEqual(["five-tees.com", "four.com", "three-tees.com"]);
  expect((await profiles()).find(({ handle }) => handle === "three.tees")?.company_id).toBe(stopped.id);
  expect(phrases).toHaveLength(maxProfileSearches);

  await rows("insert into suppressions (workspace_id, email) values ($1, 'hi@five-tees.com')", [workspace]);
  expect((await view()).profiles).toEqual([]);
  await rows("insert into social_profiles (workspace_id, search_id, network, profile_url, handle, name, email) values ($1, $2, 'instagram', 'https://www.instagram.com/x', 'x', 'X', 'hi@five-tees.com')", [workspace, search]);
  expect((await profiles()).some(({ handle }) => handle === "x")).toBe(false);
});

test("deleting a contact also removes the person from the social pages", async () => {
  answers({ "site:instagram.com": [
    page("one.tees", "One Tees", "one-tees.com"), page("two.tees", "Two Tees", "Call 503-555-0142"),
    page("three.tees", "Three Tees", "Run by Dana Sample."), page("four.tees", "Four Tees"),
  ] });
  await run();
  const { id: company } = (await companies())[0];
  const contact = await one(
    "insert into contacts (workspace_id, company_id, full_name, phone, social_url, source_url) values ($1, $2, 'Dana Sample', '+1 (503) 555-0142', 'http://instagram.com/One.Tees/', 'x') returning id",
    [workspace, company]);
  await asUser(user, (client) => client.query("select delete_contact($1, $2)", [workspace, contact.id]));
  const left = await profiles();
  expect(left.map(({ handle }) => handle)).toEqual(["four.tees", "three.tees"]);
  expect(JSON.stringify(left)).not.toContain("Dana");
});

test("a company you already have is linked, not added again", async () => {
  const lead = await one("insert into companies (workspace_id, name, domain) values ($1, 'Northline', 'shop.northline.com') returning id", [workspace]);
  answers({ "site:instagram.com": [page("northline", "Northline", "northline.com")] });
  await run();
  expect(await companies()).toHaveLength(1);
  expect((await profiles())[0].company_id).toBe(lead.id);
  expect((await view()).profiles[0].state).toBe("You already have this company.");
});

test("a website with an email of another company you have is not called new", async () => {
  answers({ "site:instagram.com": [page("northline", "Northline", "northline.com")] });
  await run();
  expect((await view()).profiles[0].state).toBe("Added to your results");
  await rows("update companies set read_problem = 'known_email' where workspace_id = $1", [workspace]);
  expect((await view()).profiles[0].state).toBe("You already have this company.");
});

test("a search that stops early keeps what was found and does not spend the searches again", async () => {
  answers({ "site:instagram.com": [page("northline", "Northline", "northline.com")], "site:facebook.com": new SearchError("quota_used") });
  await run();
  expect(phrases).toHaveLength(2);
  expect(await companies()).toHaveLength(1);
  expect(await job()).toMatchObject({ status: "failed" });
  expect((await view()).problem).toMatch(/^The search for social pages stopped early, so some may be missing\. Your search allowance is used up\./);
});

test("nothing is searched for a product that lacks its certificate", async () => {
  search = await newSearch({ certificate: true, country: "CA" });
  answers({});
  await run();
  expect(phrases).toEqual([]);
  expect((await view()).problem).toMatch(/cannot be offered/);
});

test("only members of the workspace can read the pages, and nobody signed in can change them", async () => {
  await run();
  const other = (await newUser()).id;
  await newWorkspace(other);
  const count = (id: string) => asUser(id, async (client) => (await client.query("select * from social_profiles")).rowCount);
  expect(await count(user)).toBe(5);
  expect(await count(other)).toBe(0);
  await expect(asUser(user, (client) => client.query("update social_profiles set name = 'x'"))).rejects.toThrow(/permission denied/);
  await expect(asUser(user, (client) => client.query("delete from social_profiles"))).rejects.toThrow(/permission denied/);
});
