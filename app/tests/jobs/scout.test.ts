import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { asUser, cleanUp, newUser, newWorkspace, one, rows, server } from "../db/helpers";
import { enqueue, enqueueDue, work, type JobHandlers } from "@/lib/jobs";
import { jobHandlers } from "@/lib/jobs/register";
import { pakistanDay } from "@/lib/jobs/schedule";
import { createFakeSearch } from "@/lib/search/fake";
import * as search from "@/lib/search";
import * as newSites from "@/lib/scout/new-sites";
import { loadScoutView } from "@/lib/scout/view";

vi.mock("@/lib/search", async (load) => {
  const real = await load<typeof import("@/lib/search")>();
  return { ...real, getSearchProvider: vi.fn(real.getSearchProvider) };
});
vi.mock("@/lib/scout/new-sites", async (load) => {
  const real = await load<typeof import("@/lib/scout/new-sites")>();
  return { ...real, getNewSiteSource: vi.fn(real.getNewSiteSource) };
});

let user: string;
let workspace: string;
let product: string;
const today = () => pakistanDay(new Date());

beforeEach(async () => {
  vi.unstubAllEnvs();
  vi.mocked(search.getSearchProvider).mockImplementation(createFakeSearch);
  vi.mocked(newSites.getNewSiteSource).mockImplementation(newSites.createFakeNewSites);
  user = (await newUser()).id;
  workspace = await newWorkspace(user);
  product = (await one("insert into products (workspace_id, name, category) values ($1, 'Hoodies', 'clothing') returning id", [workspace])).id as string;
  await rows("insert into scout_settings (workspace_id, is_on) values ($1, true)", [workspace]);
});
afterAll(cleanUp);

let runs = 0;
async function look(handlers: JobHandlers = { scout: jobHandlers.scout }) {
  await enqueue(server, workspace, [{ type: "scout", payload: {}, dedupe_key: `scout:test-${runs++}` }]);
  return work(server, { handlers, workspaceId: workspace, types: Object.keys(handlers) as (keyof JobHandlers)[] });
}
const settings = () => one("select * from scout_settings where workspace_id = $1", [workspace]);
const used = async () => (await one("select coalesce(sum(used), 0)::int as used from scout_days where workspace_id = $1", [workspace])).used;
const setUsed = (count: number) =>
  rows("insert into scout_days values ($1, $2, $3) on conflict (workspace_id, day) do update set used = excluded.used", [workspace, today(), count]);
const allow = (count: number) => rows("update scout_settings set daily_searches = $2 where workspace_id = $1", [workspace, count]);
const did = async () => ((await settings()).last_result as { did: string[] }).did.join("\n");
const searches = () => rows("select * from searches where workspace_id = $1 order by created_at", [workspace]);
const jobs = (type: string) => rows("select * from jobs where workspace_id = $1 and type = $2", [workspace, type]);

test("one look finds new businesses, starts the best gap, and everything is read and scored but nothing is written or saved", async () => {
  await rows("update workspaces set send_mode = 'off' where id = $1", [workspace]);
  expect(await look({ scout: jobHandlers.scout, run_search: jobHandlers.run_search, read_website: jobHandlers.read_website, score_company: jobHandlers.score_company, write_draft: jobHandlers.write_draft })).toMatchObject({ failed: 0 });

  expect((await searches()).map(({ buyer_type, country }) => [buyer_type, country])).toEqual([
    ["New businesses", "ZZ"],
    ["New businesses", "US"],
    ["Clothing brands", "US"],
  ]);
  expect(await used()).toBe(5);
  expect(await did()).toContain("Nobody has looked for clothing brands in the United States yet.");
  expect((await settings())).toMatchObject({ word_turn: 1, phrase_turn: 1, last_run_at: expect.any(Date) });

  const finds = await rows("select f.source, c.domain, c.is_finding, c.fit_score, c.country from scout_finds f join companies c on c.id = f.company_id where f.workspace_id = $1 order by c.domain", [workspace]);
  expect(finds).toHaveLength(11);
  expect(finds.every(({ is_finding }) => is_finding)).toBe(true);
  expect(finds.find(({ domain }) => domain === "northpine-apparel.example")).toMatchObject({ source: "certificate", country: null });
  expect(finds.find(({ domain }) => domain === "kerb-and-co.example")).toMatchObject({ source: "web_search" });
  expect(finds.filter(({ fit_score }) => fit_score).length).toBe(10);
  expect(await rows("select 1 from messages where workspace_id = $1", [workspace])).toHaveLength(0);
  expect((await one("select send_mode from workspaces where id = $1", [workspace])).send_mode).toBe("off");
}, 90_000);

test("when it is off, nothing happens and no job is planned", async () => {
  await rows("update scout_settings set is_on = false where workspace_id = $1", [workspace]);
  await look();
  expect(await searches()).toHaveLength(0);
  expect((await settings()).last_run_at).toBeNull();
  await enqueueDue(server, jobHandlers, { workspaceId: workspace, now: new Date("2026-12-25T10:00:00Z") });
  expect((await jobs("scout")).filter(({ status }) => status === "waiting")).toHaveLength(0);
});

test("the schedule plans one look an hour and clears old finished ones", async () => {
  const plan = (now: string) => enqueueDue(server, { scout: jobHandlers.scout }, { workspaceId: workspace, now: new Date(now) });
  await plan("2026-12-25T10:00:00Z");
  await plan("2026-12-25T10:59:00Z");
  expect((await jobs("scout")).map(({ dedupe_key }) => dedupe_key)).toEqual(["scout:2026-12-25T15"]);
  await rows("update jobs set status = 'done', created_at = '2026-11-01' where workspace_id = $1 and type = 'scout'", [workspace]);
  await plan("2026-12-25T11:00:00Z");
  expect((await jobs("scout")).map(({ dedupe_key }) => dedupe_key)).toEqual(["scout:2026-12-25T16"]);
});

test("many workers at once never pass the daily allowance, and a new day starts at 0", async () => {
  const take = (count: number, day = today()) => server.rpc("take_scout_searches", { p_workspace: workspace, p_day: day, p_count: count }).then(({ data }) => data);
  const answers = await Promise.all(Array.from({ length: 12 }, () => take(4)));
  expect(answers.filter(Boolean)).toHaveLength(5);
  expect(await used()).toBe(20);
  expect(await take(1)).toBe(false);
  expect(await take(20, "2030-01-01")).toBe(true);
  expect(await take(21, "2030-01-02")).toBe(false);
  expect(await take(-5, "2030-01-03")).toBe(false);
  await allow(0);
  expect(await take(1, "2030-01-04")).toBe(false);
});

test("when the allowance is used up it rests and keeps what it did before", async () => {
  await rows("update scout_settings set last_result = '{\"at\":\"2026-12-25T00:00:00Z\",\"did\":[\"Before\"],\"problem\":null}' where workspace_id = $1", [workspace]);
  await setUsed(20);
  await look();
  expect(await searches()).toHaveLength(0);
  expect(await did()).toBe("Before");
  expect((await settings()).last_run_at).not.toBeNull();
  expect(await loadScoutView(server, workspace)).toMatchObject({ resting: true, asleep: false, used: 20 });
});

test("too few searches left for a full search: none are spent on it", async () => {
  await allow(4);
  await look();
  expect(await used()).toBe(1);
  expect(await jobs("run_search")).toHaveLength(0);
  expect(await did()).toContain("A full search needs 4 searches, and fewer are left today.");
});

test("a second look does not repeat the search or the businesses, and two scouts at once share one row", async () => {
  await allow(100);
  await look();
  const count = Number((await one("select count(*) from companies where workspace_id = $1", [workspace])).count);
  await look();
  expect(Number((await one("select count(*) from companies where workspace_id = $1", [workspace])).count)).toBe(count);
  const gaps = (await searches()).filter(({ buyer_type }) => buyer_type !== "New businesses");
  expect(gaps.length).toBeLessThanOrEqual(2);
  expect(new Set(gaps.map(({ buyer_type }) => buyer_type)).size).toBe(gaps.length);
});

test("an old search is used again instead of adding a second one, and keeps its daily repeat", async () => {
  await allow(100);
  await rows(
    `insert into searches (workspace_id, buyer_type, country, product_id, query, repeat_daily, last_run_at, last_result)
     select $1, b, c, $2, 'x', true, now() - interval '40 days', '{"added":1}'
     from unnest(array['Clothing brands','Online stores','Print shops','Uniform shops']) b, unnest(array['US','GB','CA','NL']) c`,
    [workspace, product],
  );
  await look();
  const all = (await searches()).filter(({ buyer_type }) => buyer_type !== "New businesses");
  expect(all).toHaveLength(16);
  expect(all.every(({ repeat_daily }) => repeat_daily)).toBe(true);
  expect(await jobs("run_search")).toHaveLength(1);
  expect(await did()).toContain("was 40 days ago");
});

test("a product that the owner typed does not hide a gap, and its search is not touched", async () => {
  await rows("insert into searches (workspace_id, buyer_type, country, product_id, product_text, query, last_run_at, last_result) values ($1, 'Clothing brands', 'US', $2, 'Track suit', 'x', now(), '{}')", [workspace, product]);
  await look();
  const all = (await searches()).filter(({ buyer_type }) => buyer_type === "Clothing brands");
  expect(all.map(({ product_text, query }) => [product_text, query === "x"])).toEqual([["Track suit", true], ["", false]]);
});

test("blocked people and known companies do not come back as new businesses", async () => {
  await rows("insert into suppressions (workspace_id, email) values ($1, 'studio@slow-tram.example'), ($1, 'x@mail.olive-yard.example')", [workspace]);
  await rows("insert into companies (workspace_id, name, domain, status) values ($1, 'Known', 'kerb-and-co.example', 'contacted')", [workspace]);
  await look();
  const domains = (await rows("select c.domain from scout_finds f join companies c on c.id = f.company_id where f.workspace_id = $1", [workspace])).map(({ domain }) => domain);
  expect(domains).toHaveLength(8);
  for (const domain of ["slow-tram.example", "olive-yard.example", "kerb-and-co.example"]) expect(domains).not.toContain(domain);
});

test("a slow list of web addresses does not stop the rest", async () => {
  vi.mocked(newSites.getNewSiteSource).mockReturnValue({ name: "down", find: async () => { throw new newSites.NewSitesError("too slow"); } });
  expect(await look()).toMatchObject({ failed: 0, retried: 0 });
  expect(await did()).toContain("The public list did not answer.");
  expect(await used()).toBe(5);
});

test("a search problem is told in plain words, and the full search is not started", async () => {
  vi.mocked(search.getSearchProvider).mockReturnValue({ name: "empty", search: async () => { throw new search.SearchError("quota_used"); } });
  await look();
  expect((await settings()).last_result).toMatchObject({ problem: expect.stringMatching(/^Your search allowance is used up\./) });
  expect(await jobs("run_search")).toHaveLength(0);

  vi.mocked(search.getSearchProvider).mockImplementation(() => { throw new search.SearchError("missing_key"); });
  await setUsed(0);
  await look();
  expect((await settings()).last_result).toMatchObject({ problem: expect.stringMatching(/^Search is not connected yet\./) });
  expect(await used()).toBe(0);
});

test("without a product it says what to do and spends nothing", async () => {
  await rows("update products set is_active = false where id = $1", [product]);
  await look();
  expect((await settings()).last_result).toMatchObject({ problem: expect.stringMatching(/Add a product/) });
  expect(await used()).toBe(0);
});

test("the owner may change only the switch and the allowance, and sees only their own scout", async () => {
  const stranger = (await newUser()).id;
  await newWorkspace(stranger);
  await setUsed(3);
  await asUser(user, (client) =>
    client.query("insert into scout_settings (workspace_id, is_on, daily_searches) values ($1, true, 50) on conflict (workspace_id) do update set is_on = excluded.is_on, daily_searches = excluded.daily_searches", [workspace]));
  expect((await settings()).daily_searches).toBe(50);
  await expect(asUser(user, (client) => client.query("update scout_settings set daily_searches = 101 where workspace_id = $1", [workspace]))).rejects.toThrow(/check constraint/);
  await expect(asUser(user, (client) => client.query("update scout_settings set last_result = '{}' where workspace_id = $1", [workspace]))).rejects.toThrow(/permission denied/);
  await expect(asUser(user, (client) => client.query("update scout_days set used = 0 where workspace_id = $1", [workspace]))).rejects.toThrow(/permission denied/);
  await expect(asUser(user, (client) => client.query("select take_scout_searches($1, now()::date, 1)", [workspace]))).rejects.toThrow(/permission denied/);
  await expect(asUser(user, (client) => client.query("select save_scout_finds($1, $1, '[]')", [workspace]))).rejects.toThrow(/permission denied/);
  for (const table of ["scout_settings", "scout_days", "scout_finds"]) {
    expect((await asUser(stranger, (client) => client.query(`select 1 from ${table} where workspace_id = $1`, [workspace]))).rowCount).toBe(0);
  }
  expect((await asUser(stranger, (client) => client.query("select * from scout_searches($1)", [workspace]))).rowCount).toBe(0);
});
