import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const pictures = process.env.SOCIAL_PICTURES ?? "test-results/social-pictures";
const made: { users: string[]; workspaces: string[] } = { users: [], workspaces: [] };

async function add(table: string, row: Record<string, unknown>): Promise<string> {
  const { data, error } = await admin.from(table).insert(row).select("id").single();
  if (error) throw error;
  return data.id;
}

async function ownerWithSearch(page: Page) {
  const email = `social-${randomBytes(5).toString("hex")}@test.example`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  made.users.push(data.user.id);
  const workspace = await add("workspaces", { name: "Social pages test", is_test: true, sender_name: "Test Sender", postal_address: "1 Sample Street" });
  made.workspaces.push(workspace);
  const joined = await admin.from("members").insert({ workspace_id: workspace, user_id: data.user.id });
  if (joined.error) throw joined.error;
  const product = await add("products", { workspace_id: workspace, name: "Tracksuits", category: "clothing" });
  const search = await add("searches", { workspace_id: workspace, buyer_type: "Clothing brands", country: "US", product_id: product, query: "x" });
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  return { workspace, search };
}
const noSidewaysScroll = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
const panel = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Found on social pages" }) });
const picture = (page: Page, name: string) => panel(page).screenshot({ path: `${pictures}/${name}.png` });

test.beforeAll(() => {
  expect(new URL(url).hostname).toBe("127.0.0.1");
  mkdirSync(pictures, { recursive: true });
});
test.afterAll(async () => {
  for (const id of made.workspaces) await admin.from("workspaces").delete().eq("id", id);
  for (const id of made.users) await admin.auth.admin.deleteUser(id);
});

test("find social pages, see which ones were added, and open the others yourself", async ({ page, context }) => {
  test.setTimeout(120_000);
  // The app must never open these sites by itself.
  const opened: string[] = [];
  context.on("request", (request) => {
    if (/(instagram|facebook|linkedin)\.com$/.test(new URL(request.url()).hostname)) opened.push(request.url());
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const { search } = await ownerWithSearch(page);
  await page.goto(`/find-buyers?search=${search}`);
  const social = panel(page);
  await expect(social.getByText("The app reads only what Google shows. It never opens these pages itself.")).toBeVisible();
  await expect(social.getByText("Press Find social pages to look for businesses")).toBeVisible();
  await picture(page, "empty-1440");

  await social.getByRole("button", { name: "Find social pages" }).click();
  const items = social.getByRole("list", { name: "Social pages" }).getByRole("listitem");
  await expect(items).toHaveCount(5, { timeout: 60_000 });
  await expect(social.getByText("Added to your results")).toHaveCount(4, { timeout: 60_000 });
  await expect(social.getByRole("button", { name: "Find social pages" })).toBeEnabled({ timeout: 60_000 });

  const olive = items.filter({ hasText: "Olive Yard Test Label" });
  await expect(olive).toContainText("Facebook");
  await expect(olive).toContainText("213-555-0188");
  await expect(olive.getByRole("link", { name: /olive-yard\.example/ })).toHaveAttribute("href", "https://olive-yard.example");
  const lantern = items.filter({ hasText: "Paper Lantern Test Tees" });
  await expect(lantern).toContainText("No website found. Open the page yourself.");
  await expect(lantern).toContainText("hello@paper-lantern.example");
  const link = lantern.getByRole("link", { name: /@paper\.lantern\.tees/ });
  await expect(link).toHaveAttribute("href", "https://www.instagram.com/paper.lantern.tees");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(social.getByText("Jordan Sample")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save Olive Yard Test Label" })).toBeVisible({ timeout: 60_000 });
  await noSidewaysScroll(page);
  await picture(page, "found-1440");

  await page.setViewportSize({ width: 390, height: 844 });
  await noSidewaysScroll(page);
  await picture(page, "found-390");
  expect(opened).toEqual([]);
});

test("a problem is shown in plain words", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { workspace, search } = await ownerWithSearch(page);
  await add("jobs", {
    workspace_id: workspace, type: "find_profiles", payload: { search_id: search }, dedupe_key: `find_profiles:${search}`, status: "failed", attempts: 1,
    last_error: "Your search allowance is used up. Check your account at the search service, then search again.\nquota_used",
  });
  await page.goto(`/find-buyers?search=${search}`);
  await expect(panel(page).getByText("Your search allowance is used up.")).toBeVisible();
  await expect(page.getByText("quota_used")).toHaveCount(0);
  await expect(panel(page).getByRole("button", { name: "Find social pages" })).toBeEnabled();
  await noSidewaysScroll(page);
  await picture(page, "problem-390");
});
