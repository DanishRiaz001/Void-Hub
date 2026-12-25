import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { asUser, cleanUp, newUser, newWorkspace, one, rows, server } from "../db/helpers";
import { listSearches, loadSearchView } from "@/lib/find-buyers/view";
import { loadCountryRules } from "@/lib/find-buyers/load";
import { enqueue, work } from "@/lib/jobs";
import { jobHandlers } from "@/lib/jobs/register";
import { fakeKnownDomains } from "@/lib/search/fake";

let user: string;
let workspace: string;
let product: string;
let search: string;

const newProduct = async (extra: { certificate?: boolean } = {}) =>
  (await one(
    `insert into products (workspace_id, name, category, certificate_needed) values ($1, 'Heavyweight hoodie', 'clothing', $2) returning id`,
    [workspace, extra.certificate ?? false],
  )).id as string;
const newSearch = async (productId: string, country = "US") =>
  (await one(
    "insert into searches (workspace_id, buyer_type, country, product_id, query) values ($1, 'Clothing brands', $2, $3, 'x') returning id",
    [workspace, country, productId],
  )).id as string;
const start = (id = search) =>
  enqueue(server, workspace, [{ type: "run_search", payload: { search_id: id }, dedupe_key: `run_search:${id}` }], ["done", "failed"]);
const run = () => work(server, { handlers: jobHandlers, workspaceId: workspace });
const know = (domain: string) => rows("insert into companies (workspace_id, name, domain) values ($1, $2, $2)", [workspace, domain]);
const companies = () => rows("select * from companies where workspace_id = $1 order by domain", [workspace]);
const view = async () => {
  const saved = (await listSearches(server, workspace)).find(({ id }) => id === search)!;
  return loadSearchView(server, workspace, saved, await loadCountryRules(server));
};

beforeEach(async () => {
  vi.unstubAllEnvs();
  user = (await newUser()).id;
  workspace = await newWorkspace(user);
  product = await newProduct();
  search = await newSearch(product);
});
afterAll(cleanUp);

test("one search gives 10 results, 2 known and 8 new, and the same search again adds none", async () => {
  for (const domain of fakeKnownDomains) await know(domain);
  await start();
  const result = await run();
  expect(result).toMatchObject({ retried: 0, failed: 0 });
  expect((await one("select last_result from searches where id = $1", [search])).last_result).toEqual({ results: 10, known: 2, added: 8, problem: null });
  const found = (await companies()).filter(({ is_finding }) => is_finding);
  expect(found).toHaveLength(8);
  expect(found.every(({ fit_score, fit_reason, offer_product_id }) => fit_score && fit_reason && offer_product_id === product)).toBe(true);

  await start();
  await run();
  expect(await companies()).toHaveLength(10);
  expect((await one("select last_result from searches where id = $1", [search])).last_result).toEqual({ results: 10, known: 10, added: 0, problem: null });
  expect(Number((await one("select count(*) from contacts where workspace_id = $1", [workspace])).count)).toBeGreaterThan(5);
  expect(await rows("select email from contacts where workspace_id = $1 and email is not null group by email having count(*) > 1", [workspace])).toEqual([]);
}, 60_000);

test("emails and phones have the page they came from, and an unclear country stays empty", async () => {
  await start();
  await run();
  const northline = await one(
    `select co.country, c.email, c.source_url from companies co join contacts c on c.company_id = co.id
     where co.workspace_id = $1 and co.domain = 'northline-supply.example' and c.email is not null`, [workspace]);
  expect(northline).toEqual({ country: "US", email: "buying@northline-supply.example", source_url: "https://northline-supply.example/contact" });
  expect((await one("select country from companies where workspace_id = $1 and domain = 'slow-tram.example'", [workspace])).country).toBeNull();
  const shown = await view();
  expect(shown.findings.find(({ domain }) => domain === "slow-tram.example")?.countryNote).toMatch(/country is not clear/);
  expect(shown).toMatchObject({ working: false, searchError: null, progress: { read: 10, total: 10 } });
});

test("someone who is blocked, contacted or known by email does not come back as new", async () => {
  await rows("insert into suppressions (workspace_id, email) values ($1, 'studio@slow-tram.example'), ($1, 'someone@olive-yard.example')", [workspace]);
  await rows("update companies set status = 'contacted' where workspace_id = $1", [workspace]);
  const old = await one("insert into companies (workspace_id, name, domain, status) values ($1, 'Old', 'old-name.example', 'contacted') returning id", [workspace]);
  await rows("insert into contacts (workspace_id, company_id, email, source_url) values ($1, $2, 'hello@kerb-and-co.example', 'Imported from the old app')", [workspace, old.id]);
  await start();
  await run();
  const domains = (await view()).findings.map(({ domain }) => domain);
  // The outlet for big brands is the seventh. It is shown as "not a buyer".
  expect(domains).toHaveLength(6);
  for (const domain of ["slow-tram.example", "olive-yard.example", "kerb-and-co.example"]) expect(domains).not.toContain(domain);
});

test("a stop halfway: companies whose reading was never planned are picked up by the next run", async () => {
  await start();
  await work(server, { handlers: jobHandlers, workspaceId: workspace, types: ["run_search"] });
  await rows("delete from jobs where workspace_id = $1 and type = 'read_website'", [workspace]);
  await start();
  await run();
  expect((await companies()).every(({ fit_score }) => fit_score !== null)).toBe(true);
});

test("without a search key the owner is told what to do", async () => {
  vi.stubEnv("USE_FAKES", "false");
  vi.stubEnv("SERPER_API_KEY", "");
  vi.stubEnv("BRAVE_API_KEY", "");
  await start();
  await run();
  expect((await view()).searchError).toMatch(/^Search is not connected yet\. Add a search key/);
});

test("fakes are refused on the live website", async () => {
  vi.stubEnv("VERCEL_ENV", "production");
  await start();
  await run();
  expect(await companies()).toHaveLength(0);
});

test("a product that lacks its certificate cannot be offered", async () => {
  search = await newSearch(await newProduct({ certificate: true }));
  await start();
  await run();
  expect((await view()).searchError).toMatch(/cannot be offered/);
  expect(await companies()).toHaveLength(0);
});

const typedSearch = async (text: string, productId: string | null, country = "US") =>
  (await one(
    "insert into searches (workspace_id, buyer_type, country, product_id, product_text, query) values ($1, 'Clothing brands', $2, $3, $4, 'x') returning id",
    [workspace, country, productId, text],
  )).id as string;

test("the outlet for big brands is judged, scored low and kept apart from the buyers", async () => {
  await start();
  await run();
  const outlet = await one("select * from companies where workspace_id = $1 and domain = 'harbor-mall-outlet.example'", [workspace]);
  expect(outlet).toMatchObject({ could_buy: "no", business_evidence: "Big brands for less." });
  expect(outlet.fit_score).toBeLessThanOrEqual(3);
  const brand = await one("select * from companies where workspace_id = $1 and domain = 'northline-supply.example'", [workspace]);
  expect(brand).toMatchObject({ could_buy: "yes", business_kind: "own_brand" });
  expect(brand.fit_score).toBeGreaterThanOrEqual(8);
  expect(brand.buy_signals).toEqual(expect.arrayContaining(["own_label", "similar_products", "contact_details"]));

  const shown = await view();
  expect(shown.notBuyers.map(({ domain }) => domain)).toEqual(["harbor-mall-outlet.example"]);
  expect(shown.findings).toHaveLength(9);
  expect(shown.goodToSave).toBe(shown.findings.filter(({ score }) => score! >= 7).length);
  expect(shown.progress).toEqual({ read: 10, total: 10 });
  // A company that was refused is never counted, also when an old score is high.
  await rows("update companies set fit_score = 9 where id = $1", [outlet.id]);
  expect((await view()).goodToSave).toBe(shown.goodToSave);
});

test("two searches with different typed products live side by side, and the same one only once", async () => {
  const first = await typedSearch("velour tracksuit", product);
  const second = await typedSearch("compression socks", product);
  expect(first).not.toBe(second);
  await expect(typedSearch("velour tracksuit", product)).rejects.toThrow(/one_row_per_search/);
  // Two searches that differ only in the product stay possible after both products are deleted.
  await typedSearch("velour tracksuit", await newProduct());
  await rows("delete from products where workspace_id = $1", [workspace]);
  expect(await rows("select id from searches where workspace_id = $1 and product_text = 'velour tracksuit'", [workspace])).toHaveLength(2);
});

test("a typed product is searched without a saved product, and scored with the saved ones", async () => {
  search = await typedSearch("velour tracksuit", null);
  await start();
  await run();
  const shown = await view();
  expect(shown.searchError).toBeNull();
  expect(shown.search.product_text).toBe("velour tracksuit");
  expect(shown.findings).toHaveLength(9);
  expect((await companies()).every(({ offer_product_id }) => offer_product_id === product)).toBe(true);
});

test("medical tools without a certificate: buyers are found and scored, but nothing is offered or written", async () => {
  search = await typedSearch("surgical scissors", product);
  await start();
  await run();
  const found = await companies();
  expect(found).toHaveLength(10);
  expect(found.every(({ fit_score, offer_product_id }) => fit_score && offer_product_id === null)).toBe(true);
  await rows("update workspaces set sender_name = 'Test' where id = $1", [workspace]);
  await rows("update companies set is_finding = false where workspace_id = $1", [workspace]);
  expect((await server.rpc("enqueue_drafts", { p_workspace: workspace })).data).toBe(0);
});

test("a deleted person also leaves the sentence that was kept as evidence", async () => {
  const company = await one(
    "insert into companies (workspace_id, name, domain, business_evidence) values ($1, 'A', 'a.example', 'Dana Sample draws every hoodie. Ask Dana.') returning id", [workspace]);
  const contact = await one("insert into contacts (workspace_id, company_id, full_name, source_url) values ($1, $2, 'Dana Sample', 'https://a.example') returning id", [workspace, company.id]);
  await asUser(user, (client) => client.query("select delete_contact($1, $2)", [workspace, contact.id]));
  expect((await one("select business_evidence from companies where id = $1", [company.id])).business_evidence).not.toMatch(/Dana|Sample/);
});

test("a finding becomes a lead when it is contacted or when a person is added by hand", async () => {
  const add = async (domain: string) =>
    (await one("insert into companies (workspace_id, name, domain, is_finding) values ($1, 'A', $2, true) returning id", [workspace, domain])).id;
  const finding = async (id: unknown) => (await one("select is_finding from companies where id = $1", [id])).is_finding;
  const [contacted, byHand] = [await add("a.example"), await add("b.example")];
  await rows("update companies set status = 'contacted' where id = $1", [contacted]);
  expect(await finding(contacted)).toBe(false);
  await asUser(user, (client) => client.query("insert into contacts (workspace_id, company_id, source_url) values ($1, $2, 'https://b.example')", [workspace, byHand]));
  expect(await finding(byHand)).toBe(false);
});
