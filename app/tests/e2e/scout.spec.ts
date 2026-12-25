import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const pictures = "test-results/scout-pictures";
const run = randomBytes(5).toString("hex");
const made: { users: string[]; workspaces: string[] } = { users: [], workspaces: [] };

async function add(table: string, row: Record<string, unknown>): Promise<string> {
  const { data, error } = await admin.from(table).insert(row).select("id").single();
  if (error) throw error;
  return data.id;
}
async function put(table: string, row: Record<string, unknown>) {
  const { error } = await admin.from(table).upsert(row);
  if (error) throw error;
}

async function newOwner(page: Page, name: string): Promise<string> {
  const email = `scout-${name}-${run}@test.example`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  made.users.push(data.user.id);
  const workspace = await add("workspaces", { name: "Scout test", is_test: true, sender_name: "Test Sender", postal_address: "1 Sample Street" });
  made.workspaces.push(workspace);
  await put("members", { workspace_id: workspace, user_id: data.user.id });
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  return workspace;
}

const addProduct = (workspace: string) => add("products", { workspace_id: workspace, name: "Hoodies", category: "clothing" });
async function looksRight(page: Page, name: string) {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({ path: `${pictures}/${name}-${width}.png`, fullPage: true });
  }
}

test.beforeAll(() => {
  expect(new URL(url).hostname).toBe("127.0.0.1");
  mkdirSync(pictures, { recursive: true });
});
test.afterAll(async () => {
  for (const id of made.workspaces) await admin.from("workspaces").delete().eq("id", id);
  for (const id of made.users) await admin.auth.admin.deleteUser(id);
});

test("the owner turns the scout on, sees new businesses with their score, and turns it off", async ({ page }) => {
  test.setTimeout(120_000);
  const workspace = await newOwner(page, "main");
  await addProduct(workspace);
  await page.goto("/scout");
  await expect(page.getByRole("heading", { name: "The scout is off" })).toBeVisible();
  await expect(page.getByText("Practice mode is on.")).toBeVisible();
  await expect(page.getByText("0 of 20 used")).toBeVisible();
  await expect(page.getByText("2,500 searches in total")).toBeVisible();
  await expect(page.getByText("only while this Mac is on, awake")).toBeVisible();
  const next = page.getByRole("region").or(page.locator("section")).filter({ has: page.getByRole("heading", { name: "What it looks at next" }) });
  await expect(next.getByRole("listitem")).toHaveCount(5);
  await expect(next.getByRole("listitem").first()).toContainText("Nobody has looked for clothing brands in the United States yet.");
  await looksRight(page, "off");

  await page.getByRole("button", { name: "Turn the scout on" }).click();
  await expect(page.getByRole("heading", { name: "The scout is on" })).toBeVisible();
  await expect(page.getByText("5 of 20 used")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Started a search. Nobody has looked for clothing brands in the United States yet.")).toBeVisible({ timeout: 30_000 });

  const kerb = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Kerb & Test Co" }) });
  await expect.poll(async () => { await page.reload(); return kerb.textContent(); }, { timeout: 60_000, intervals: [1000] }).toContain("of 10");
  await expect(kerb).toContainText("Web search, first seen");
  await expect(kerb.getByRole("link", { name: /kerb-and-co\.example/ })).toHaveAttribute("href", "https://kerb-and-co.example");
  await expect(page.getByText(/New web address, first seen/)).toHaveCount(2);
  await looksRight(page, "on");
  const { data: leads } = await admin.from("companies").select("id").eq("workspace_id", workspace).eq("is_finding", false);
  expect(leads).toEqual([]);

  await kerb.getByRole("link", { name: /^Open its search/ }).click();
  await expect(page).toHaveURL(/\/find-buyers\?search=/);
  await expect(page.getByRole("heading", { name: /new businesses found in the United States/ })).toBeVisible();

  await page.goto("/scout");
  await page.getByRole("button", { name: "Turn the scout off" }).click();
  await expect(page.getByRole("heading", { name: "The scout is off" })).toBeVisible();
  const { data: saved } = await admin.from("scout_settings").select("is_on").eq("workspace_id", workspace).single();
  expect(saved).toEqual({ is_on: false });
});

test("the daily allowance can be changed from 0 to 100", async ({ page }) => {
  const workspace = await newOwner(page, "allowance");
  await addProduct(workspace);
  await page.goto("/scout");
  const field = page.getByLabel("Searches a day");
  await field.fill("101");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Enter a whole number from 0 to 100.")).toBeVisible();
  await field.fill("40");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("0 of 40 used")).toBeVisible();
  await expect(page.getByText("they last about 62 days")).toBeVisible();
  const { data } = await admin.from("scout_settings").select("is_on, daily_searches").eq("workspace_id", workspace).single();
  expect(data).toEqual({ is_on: false, daily_searches: 40 });
});

test("it says plainly when it rests, when nothing starts it, and when something is missing", async ({ page }) => {
  const workspace = await newOwner(page, "states");
  await page.goto("/scout");
  await expect(page.getByRole("heading", { name: "Add a product first." })).toBeVisible();

  const product = await addProduct(workspace);
  const at = "2026-01-05T04:00:00Z";
  const problem = "Search is not connected yet. Add a search key to the settings.";
  await put("scout_settings", { workspace_id: workspace, is_on: true, last_run_at: at, last_result: { at, did: ["Looked for new web addresses."], problem } });
  await page.goto("/scout");
  await expect(page.getByText(/It has not looked since 5 January at 09:00, Pakistan time\..*npm run agent/)).toBeVisible();
  await expect(page.getByText(problem)).toBeVisible();

  const search = await add("searches", { workspace_id: workspace, buyer_type: "New businesses", country: "US", product_id: product, query: "x" });
  for (const [name, domain, extra] of [
    ["Lead Test Shop with quite a long business name", "a-very-long-address-for-a-small-test-shop.example", { is_finding: false, fit_score: 9 }],
    ["Refused Test List", "refused.example", { is_finding: true, fit_score: 1, could_buy: "no" }],
    ["Stopped Test Shop", "stopped.example", { is_finding: true, status: "stopped" }],
  ] as const) {
    const company = await add("companies", { workspace_id: workspace, search_id: search, name, domain, ...extra });
    await put("scout_finds", { company_id: company, workspace_id: workspace, source: "certificate", first_seen: at, reason: "Its web address got its first public certificate in the last 14 days." });
  }
  const day = new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
  await put("scout_days", { workspace_id: workspace, day, used: 20 });
  await page.goto("/scout");
  await expect(page.getByText("It rests until tomorrow, Pakistan time.")).toBeVisible();
  await expect(page.getByText("Stopped Test Shop")).toHaveCount(0);
  await expect(page.getByText("Refused Test List")).toHaveCount(0);
  await looksRight(page, "resting");
  await page.getByRole("link", { name: /^Open the lead/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Lead Test Shop/ })).toBeVisible();
});

test("on a phone the scout is one tap away", async ({ page }) => {
  await newOwner(page, "phone");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("navigation", { name: "More pages" }).getByRole("link", { name: "Scout" }).click();
  await expect(page).toHaveURL("/scout");
  await expect(page.getByRole("heading", { level: 1, name: "Scout" })).toBeVisible();
});
