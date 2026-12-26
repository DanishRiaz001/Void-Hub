import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const pictures = process.env.FIND_BUYERS_PICTURES ?? "test-results/find-buyers-pictures";
const run = randomBytes(5).toString("hex");
const made: { users: string[]; workspaces: string[] } = { users: [], workspaces: [] };

async function add(table: string, row: Record<string, unknown>): Promise<string> {
  const { data, error } = await admin.from(table).insert(row).select("id").single();
  if (error) throw error;
  return data.id;
}

async function newOwner(name: string) {
  const email = `find-${name}-${run}@test.example`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  made.users.push(data.user.id);
  const workspace = await add("workspaces", { name: "Find buyers test", is_test: true, sender_name: "Test Sender", postal_address: "1 Sample Street" });
  made.workspaces.push(workspace);
  const joined = await admin.from("members").insert({ workspace_id: workspace, user_id: data.user.id });
  if (joined.error) throw joined.error;
  return { email, password, workspace };
}
type Owner = Awaited<ReturnType<typeof newOwner>>;

const addProduct = (workspace: string, name: string, extra: Record<string, unknown> = {}) =>
  add("products", { workspace_id: workspace, name, category: "clothing", ...extra });

async function signIn(page: Page, { email, password }: Owner) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
}
const picture = (page: Page, name: string) => page.screenshot({ path: `${pictures}/${name}.png`, fullPage: true });
const noSidewaysScroll = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
async function count(table: string, workspace: string, filter: Record<string, unknown> = {}) {
  const { count: total, error } = await admin.from(table).select("*", { count: "exact", head: true }).eq("workspace_id", workspace).match(filter);
  if (error) throw error;
  return total;
}

test.beforeAll(() => {
  expect(new URL(url).hostname).toBe("127.0.0.1");
  mkdirSync(pictures, { recursive: true });
});
test.afterAll(async () => {
  for (const id of made.workspaces) await admin.from("workspaces").delete().eq("id", id);
  for (const id of made.users) await admin.auth.admin.deleteUser(id);
});

test("search, save the good matches, find them in Leads, and search again without duplicates", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1360, height: 1080 });
  const owner = await newOwner("main");
  await addProduct(owner.workspace, "Hoodies");
  await addProduct(owner.workspace, "Motorbike suits", { category: "motorbike", certificate_needed: true });
  for (const domain of ["northpine-apparel.example", "copper-finch.example"]) {
    await add("companies", { workspace_id: owner.workspace, name: `Known ${domain}`, domain });
  }
  await signIn(page, owner);
  await page.goto("/find-buyers");
  await expect(page.getByText("No searches yet.")).toBeVisible();
  await expect(page.getByLabel("What will you offer?").locator("option", { hasText: "Motorbike suits (needs a certificate)" })).toBeDisabled();
  await picture(page, "empty-1360");

  await page.getByLabel("Repeat this search every morning").check();
  await page.getByRole("button", { name: "Search now" }).click();
  await expect(page).toHaveURL(/search=/);
  await expect(page.getByText("You can leave this page.")).toBeVisible();
  await picture(page, "working-1360");
  await expect(page.getByText("Last search: 10 results, 8 new, 2 you already had.")).toBeVisible({ timeout: 60_000 });
  // Eight companies are new. One of them is an outlet for big brands, so it is counted as "not a buyer".
  await expect(page.getByRole("heading", { name: "7 clothing brands found in the United States" })).toBeVisible();

  const { data: searches } = await admin.from("searches").select("id, repeat_daily").eq("workspace_id", owner.workspace);
  expect(searches).toEqual([{ id: expect.any(String), repeat_daily: true }]);
  const items = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /^Save / }) });
  await expect(items).toHaveCount(7);
  const northline = items.filter({ hasText: "Northline Test Supply" });
  await expect(northline).toContainText("Own brand");
  await expect(northline).toContainText("Could buy");
  await expect(northline).toContainText("has its own label");
  await expect(northline).toContainText("buying@northline-supply.example");
  const outlet = page.getByRole("list", { name: "Not buyers" });
  await expect(outlet).toBeHidden();
  await picture(page, "results-1360");
  await page.getByText("Not buyers (1)").click();
  await expect(outlet).toContainText("Harbor Mall");
  await expect(outlet).toContainText("This shop seems to live from other brands");
  await expect(outlet).toContainText("From its website: “Big brands for less.”");
  await picture(page, "not-buyers-1360");

  await page.goto("/leads");
  await expect(page.getByText("Northline Test Supply")).toHaveCount(0);
  await page.goto("/find-buyers");
  await page.getByRole("button", { name: "Save Northline Test Supply" }).click();
  await expect(page.getByText("1 company is now in Leads.")).toBeVisible();
  await expect(page.getByText("Saved", { exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Save all scoring 7 or more" }).click();
  await expect(page.getByText(/6 companies are now in Leads\./)).toBeVisible();
  await expect(page.getByText("Saved", { exact: true })).toHaveCount(7);
  await page.reload();
  await page.getByText("Not buyers (1)").click();
  await expect(page.getByRole("button", { name: /^Save Harbor Mall/ })).toBeEnabled();
  await picture(page, "saved-1360");

  await page.goto("/leads");
  for (const name of ["Northline Test Supply", "Kerb & Test Co", "Olive Yard Test Label"]) {
    await expect(page.getByRole("link", { name }).first()).toBeVisible();
  }
  await expect(page.getByText("Harbor Mall")).toHaveCount(0);
  await picture(page, "leads-1360");
  await expect.poll(() => count("messages", owner.workspace, { status: "draft" }), { timeout: 20_000 }).toBeGreaterThan(0);
  expect(await count("messages", owner.workspace, { status: "approved" })).toBe(0);

  await page.goto("/find-buyers");
  await page.getByRole("button", { name: "Search now" }).click();
  await expect(page.getByText("Last search: 10 results, 0 new, 10 you already had.")).toBeVisible({ timeout: 60_000 });
  expect(await count("companies", owner.workspace)).toBe(10);

  await page.getByRole("button", { name: /^Stop repeating/ }).click();
  await expect(page.getByText("Runs only when you search")).toBeVisible();
  expect(await count("searches", owner.workspace, { repeat_daily: true })).toBe(0);
});

test("Germany can be searched, and the screen says that email is blocked there", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const owner = await newOwner("germany");
  const product = await addProduct(owner.workspace, "Heavyweight hoodies with a rather long product name");
  await signIn(page, owner);
  await page.goto("/find-buyers");
  await page.getByLabel("Where are they?").selectOption({ label: "Germany" });
  await expect(page.getByText("Email is blocked in Germany.")).toBeVisible();

  const search = await add("searches", {
    workspace_id: owner.workspace, buyer_type: "Clothing brands", country: "DE", product_id: product, query: "x",
    last_run_at: new Date().toISOString(), last_result: { results: 3, known: 0, added: 3, problem: null },
  });
  const finding = { workspace_id: owner.workspace, search_id: search, is_finding: true };
  await add("companies", { ...finding, name: "Blaue Laterne Test Mode", domain: "blaue-laterne.example", country: "DE", fit_score: 9, fit_reason: "Sells its own hoodies.", offer_product_id: product });
  await add("companies", { ...finding, name: "Unclear Test Brand", domain: "unclear-brand.example", fit_score: 8, fit_reason: "Small brand with a new drop each month.", offer_product_id: product });
  await add("companies", { ...finding, name: "Closed Door Test Shop", domain: "closed-door.example", read_problem: "robots" });
  await page.goto("/find-buyers");
  await expect(page.getByText("Email is blocked in Germany. You can save it")).toBeVisible();
  await expect(page.getByText("The country is not clear.")).toBeVisible();
  await expect(page.getByText("This website asks programs not to read it.")).toBeVisible();
  await noSidewaysScroll(page);
  await picture(page, "germany-390");
  await page.getByRole("button", { name: "Save Blaue Laterne Test Mode" }).click();
  await expect(page.getByText("1 company is now in Leads.")).toBeVisible();
  expect(await count("jobs", owner.workspace, { type: "write_draft" })).toBe(0);
  await page.setViewportSize({ width: 768, height: 1024 });
  await noSidewaysScroll(page);
  await picture(page, "germany-768");
});

test("the owner types a product, and medical tools are searched without writing an offer", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const owner = await newOwner("typed");
  await addProduct(owner.workspace, "Hoodies");
  await addProduct(owner.workspace, "Surgical scissors", { category: "medical", certificate_needed: true });
  await signIn(page, owner);
  await page.goto("/find-buyers");
  const box = page.getByLabel("Type any product name");
  await box.fill("Velour Tracksuit");
  await expect(page.getByText("Which of your products is closest?")).toBeVisible();
  await page.getByLabel("Which of your products is closest?").selectOption({ label: "None of these" });
  await page.getByRole("button", { name: "Search now" }).click();
  await expect(page.getByText("Searched for: velour tracksuit")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Last search: 10 results, 10 new, 0 you already had.")).toBeVisible({ timeout: 60_000 });
  await noSidewaysScroll(page);
  await picture(page, "typed-390");

  await box.fill("surgical scissors");
  await expect(page.getByText("Medical tools need a certificate.")).toBeVisible();
  await noSidewaysScroll(page);
  await picture(page, "medical-390");
  await page.getByRole("button", { name: "Search now" }).click();
  await expect(page.getByText("No offer is written to these companies until the certificate is in Products.")).toBeVisible({ timeout: 60_000 });

  // The same words again use the same search, and different words get their own.
  await box.fill("  SURGICAL scissors ");
  await page.getByRole("button", { name: "Search now" }).click();
  await expect(page.getByText("Last search: 10 results, 0 new, 10 you already had.")).toBeVisible({ timeout: 60_000 });
  expect(await count("searches", owner.workspace)).toBe(2);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await noSidewaysScroll(page);
  await picture(page, "typed-1440");
});

test("a company that was judged as no buyer stays closed, is never saved with the rest, and can be saved by hand", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const owner = await newOwner("refused");
  const product = await addProduct(owner.workspace, "Hoodies");
  const search = await add("searches", {
    workspace_id: owner.workspace, buyer_type: "Clothing brands", country: "US", product_id: product, query: "x",
    last_run_at: new Date().toISOString(), last_result: { results: 2, known: 0, added: 2, problem: null },
  });
  const finding = { workspace_id: owner.workspace, search_id: search, is_finding: true, country: "US", offer_product_id: product };
  await add("companies", { ...finding, name: "Good Test Label", domain: "good-label.example", fit_score: 9, fit_reason: "Sells its own hoodies.", business_kind: "own_brand", could_buy: "yes", business_evidence: "We draw every hoodie ourselves.", buy_signals: ["own_label"] });
  // The high score is wrong on purpose: the answer "no" counts more.
  await add("companies", { ...finding, name: "Sialkot Test Factory", domain: "test-factory.example", fit_score: 9, fit_reason: "This is a factory that makes such products itself, so it is a competitor.", business_kind: "manufacturer_competitor", could_buy: "no", business_evidence: "Leading manufacturer and exporter of tracksuits." });
  await signIn(page, owner);
  await page.goto("/find-buyers");
  await expect(page.getByRole("heading", { name: "1 clothing brand found in the United States" })).toBeVisible();
  await expect(page.getByText("Sialkot Test Factory")).toBeHidden();
  await page.getByRole("button", { name: "Save all scoring 7 or more" }).click();
  await expect(page.getByText(/^1 company is now in Leads\./)).toBeVisible();
  expect(await count("companies", owner.workspace, { is_finding: true })).toBe(1);

  await page.getByText("Not buyers (1)").click();
  await expect(page.getByText("so it is a competitor.")).toBeVisible();
  await noSidewaysScroll(page);
  await picture(page, "not-buyers-390");
  await page.getByRole("button", { name: "Save Sialkot Test Factory" }).click();
  await expect.poll(() => count("companies", owner.workspace, { is_finding: false })).toBe(2);
});

test("problems say what happened and what to do", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const owner = await newOwner("problems");
  await signIn(page, owner);
  await page.goto("/find-buyers");
  await expect(page.getByText("Add a product first.")).toBeVisible();
  const product = await addProduct(owner.workspace, "Hoodies");
  const search = await add("searches", { workspace_id: owner.workspace, buyer_type: "Clothing brands", country: "US", product_id: product, query: "x" });
  await add("jobs", {
    workspace_id: owner.workspace, type: "run_search", payload: { search_id: search }, dedupe_key: `run_search:${search}`, status: "failed", attempts: 1,
    last_error: "Search is not connected yet. Add the Brave Search key to the settings as BRAVE_API_KEY, then search again.\nmissing_key",
  });
  await page.goto("/find-buyers");
  await expect(page.getByRole("heading", { name: "Search is not connected yet." })).toBeVisible();
  await expect(page.getByText("Add the Brave Search key to the settings")).toBeVisible();
  await expect(page.getByText("missing_key")).toHaveCount(0);
  await noSidewaysScroll(page);
  await picture(page, "not-connected-390");
});

test("a medical specialty only shows for medical suppliers, and any country can be chosen", async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 1080 });
  const owner = await newOwner("specialty");
  await addProduct(owner.workspace, "Surgical scissors", { category: "medical", certificate_needed: true });
  await signIn(page, owner);
  await page.goto("/find-buyers");

  await expect(page.getByLabel("Which specialty?")).toBeHidden();
  await page.getByLabel("Who buys from you?").selectOption({ label: "Medical suppliers" });
  await expect(page.getByLabel("Which specialty?")).toBeVisible();
  await expect(page.getByLabel("Which specialty?")).toHaveValue("Any specialty");

  // A country outside the old 6-country list is selectable, and still waits for permission, not "allowed".
  await page.getByLabel("Where are they?").selectOption({ label: "Brazil" });
  await expect(page.getByText("Confirm permission for each contact in Brazil")).toBeVisible();
  await page.getByLabel("Where are they?").selectOption({ label: "Mexico" });
  await expect(page.getByText("Confirm permission for each contact in Mexico")).toBeVisible();

  await page.getByLabel("Which specialty?").selectOption({ label: "Neurosurgeons" });
  await page.getByLabel("Who buys from you?").selectOption({ label: "Clothing brands" });
  await expect(page.getByLabel("Which specialty?")).toBeHidden();

  // Switching back to Medical suppliers resets the specialty, instead of keeping the old choice hidden.
  await page.getByLabel("Who buys from you?").selectOption({ label: "Medical suppliers" });
  await expect(page.getByLabel("Which specialty?")).toHaveValue("Any specialty");
});

test("another owner's search cannot be opened", async ({ page }) => {
  const [first, second] = [await newOwner("first"), await newOwner("second")];
  const product = await addProduct(first.workspace, "Hoodies");
  await addProduct(second.workspace, "Hoodies");
  const search = await add("searches", { workspace_id: first.workspace, buyer_type: "Print shops", country: "CA", product_id: product, query: "x" });
  await signIn(page, second);
  await page.goto(`/find-buyers?search=${search}`);
  await expect(page.getByText("No searches yet.")).toBeVisible();
});

test("the worker refuses a call without the right secret, and near addresses stay closed", async ({ request }) => {
  expect((await request.post("/api/worker")).status()).toBe(401);
  expect((await request.post("/api/worker", { headers: { authorization: `Bearer ${"x".repeat(64)}` } })).status()).toBe(401);
  for (const path of ["/api/worker/x", "/api/workers"]) {
    const answer = await request.post(path, { maxRedirects: 0 });
    expect(answer.headers().location, path).toContain("/sign-in");
  }
});
