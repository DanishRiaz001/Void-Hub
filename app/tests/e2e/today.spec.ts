import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const password = randomBytes(18).toString("base64url");
const users: string[] = [];
const workspaces: string[] = [];
const stages = { new: 1105, contacted: 4, replied: 3, sample: 2, won: 1, lost: 2, stopped: 1 };

async function add(table: string, rows: object[]): Promise<{ id: string }[]> {
  const { data, error } = await admin.from(table).insert(rows).select("id");
  expect(error).toBeNull();
  return data!;
}

async function makeDesk() {
  const email = `today-${randomBytes(6).toString("hex")}@test.example`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  users.push(data.user!.id);
  const [{ id }] = await add("workspaces", [
    { name: "Browser test", is_test: true, send_mode: "off", sender_name: "Test Sender", postal_address: "1 Sample Street" },
  ]);
  workspaces.push(id);
  expect((await admin.from("members").insert({ workspace_id: id, user_id: data.user!.id })).error).toBeNull();
  return { email, id, userId: data.user!.id };
}

async function fill(id: string, userId: string) {
  const longAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const companies = Object.entries(stages).flatMap(([status, total]) =>
    Array.from({ length: total }, (_, index) => ({
      workspace_id: id, name: "Made-up Company", domain: `${randomUUID()}.example`, country: "US", status,
      created_at: index % 2 ? longAgo : new Date().toISOString(),
    })),
  );
  const saved: string[] = [];
  for (let start = 0; start < companies.length; start += 500) {
    saved.push(...(await add("companies", companies.slice(start, start + 500))).map((row) => row.id));
  }
  await add("companies", [{ workspace_id: id, name: "Found only", domain: `${randomUUID()}.example`, is_finding: true }]);
  const contacts = await add("contacts", saved.slice(0, 20).map((company_id, index) => ({
    workspace_id: id, company_id, email: `buyer${index}@${randomUUID()}.example`, source_url: "https://source.example",
  })));
  const message = (index: number, status = "draft") => ({
    workspace_id: id, contact_id: contacts[index].id, subject: "Hi", body: "Hello", status,
    approved_by: status === "draft" ? null : userId,
  });
  await add("messages", [0, 1, 2, 3, 4].map((index) => message(index)));
  const leaving = await add("messages", [5, 6, 7, 8].map((index) => message(index, "approved")));
  const results = ["needs_check", "failed", "sent", "sent"];
  for (const [index, { id: messageId }] of leaving.entries()) {
    for (const values of [
      { status: "sending", claimed_at: new Date().toISOString() },
      { status: results[index], sent_at: results[index] === "sent" ? new Date().toISOString() : null },
    ]) {
      expect((await admin.from("messages").update(values).eq("id", messageId)).error).toBeNull();
    }
  }
  const labels = ["interested", "interested", "question", null, "auto_reply"];
  await add("replies", labels.map((label, index) => ({
    workspace_id: id, contact_id: contacts[10 + index].id, provider_id: randomUUID(), body: "text", label,
  })));
  await add("replies", [{
    workspace_id: id, contact_id: contacts[16].id, provider_id: randomUUID(), body: "text", label: "question",
    handled_at: new Date().toISOString(), received_at: longAgo,
  }]);
  const [product] = await add("products", [{ workspace_id: id, name: "Sample hoodie", category: "clothing" }]);
  await add("orders", [150, 80, 60].map((quantity) => ({ workspace_id: id, company_id: saved[0], product_id: product.id, quantity })));
  await add("jobs", ["run_search", "read_website", "read_website"].map((type) => ({
    workspace_id: id, type, dedupe_key: randomUUID(), status: "failed", last_error: "made up",
  })));
}

type Filter = [method: "eq" | "gte" | "is" | "or", ...values: [string, unknown] | [string]];
async function count(table: string, workspace: string, ...filters: Filter[]) {
  let query = admin.from(table).select("*", { count: "exact", head: true }).eq("workspace_id", workspace);
  for (const [method, column, value] of filters) {
    query = method === "or" ? query.or(column) : method === "is" ? query.is(column, value as null) : query[method](column, value as string);
  }
  const { count: total, error } = await query;
  expect(error).toBeNull();
  return total!;
}

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
}

let full: Awaited<ReturnType<typeof makeDesk>>;
let blank: Awaited<ReturnType<typeof makeDesk>>;
test.beforeAll(async () => {
  expect(new URL(url).hostname).toBe("127.0.0.1");
  [full, blank] = [await makeDesk(), await makeDesk()];
  await fill(full.id, full.userId);
});
test.afterAll(async () => {
  await admin.from("orders").delete().in("workspace_id", workspaces);
  expect((await admin.from("workspaces").delete().in("id", workspaces)).error).toBeNull();
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

const shown = async (page: Page, key: string) => Number((await page.locator(`[data-count="${key}"]`).innerText()).replaceAll(",", ""));

test("every number equals a direct count in the database", async ({ page }) => {
  await signIn(page, full.email);
  await expect(page.getByRole("heading", { level: 1, name: "Today", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Three jobs need you today" })).toBeVisible();

  const open: Filter = ["or", "label.is.null,label.not.in.(stop,auto_reply)"];
  expect(await shown(page, "replies")).toBe(await count("replies", full.id, ["is", "handled_at", null], open));
  expect(await shown(page, "drafts")).toBe(await count("messages", full.id, ["eq", "status", "draft"]));
  expect(await shown(page, "quotes")).toBe(await count("orders", full.id, ["eq", "stage", "quote"], ["is", "quote_approved_at", null]));
  expect([await shown(page, "replies"), await shown(page, "drafts"), await shown(page, "quotes")]).toEqual([4, 5, 3]);

  for (const [status, total] of Object.entries(stages)) {
    const direct = await count("companies", full.id, ["eq", "status", status], ["eq", "is_finding", false]);
    expect([status, await shown(page, `stage-${status}`)]).toEqual([status, direct]);
    if (!["new", "replied", "stopped"].includes(status)) expect(direct).toBe(total);
  }
  expect(await shown(page, "stage-new")).toBeGreaterThan(1000);

  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
  const start = new Date(`${day}T00:00:00+05:00`).toISOString();
  const done = {
    leads: await count("companies", full.id, ["gte", "created_at", start], ["eq", "is_finding", false]),
    messages: await count("messages", full.id, ["gte", "created_at", start]),
    sent: await count("messages", full.id, ["eq", "status", "sent"], ["gte", "sent_at", start]),
    replies: await count("replies", full.id, ["gte", "received_at", start]),
  };
  for (const [kind, total] of Object.entries(done)) {
    const text = await page.locator(`[data-done="${kind}"] span`).last().innerText();
    expect([kind, Number(text.replace(/\D/g, ""))]).toEqual([kind, total]);
  }
  expect(done).toMatchObject({ messages: 9, sent: 2, replies: 5 });

  const problem = (key: string) => page.locator(`[data-problem="${key}"]`);
  await expect(problem("unknown_sends")).toContainText(`${await count("messages", full.id, ["eq", "status", "needs_check"])} email may or may not`);
  await expect(problem("failed_sends")).toContainText(`${await count("messages", full.id, ["eq", "status", "failed"])} email could not`);
  await expect(problem("run_search")).toContainText(`${await count("jobs", full.id, ["eq", "status", "failed"], ["eq", "type", "run_search"])} search failed`);
  await expect(problem("read_website")).toContainText(`${await count("jobs", full.id, ["eq", "status", "failed"], ["eq", "type", "read_website"])} websites`);

  await page.screenshot({ path: "test-results/screens/today-full-1360.png", fullPage: true });
});

test("each job, stage and problem opens its screen in one click", async ({ page }) => {
  await signIn(page, full.email);
  const main = page.getByRole("main");
  for (const [name, path, title] of [
    [/Buyers have replied/, "/messages?tab=replies", "Messages"],
    [/Messages are ready to check/, "/messages", "Messages"],
    [/Quotes need your price/, "/orders", "Orders"],
    [/^contacted 4$/i, "/leads?status=contacted", "Leads"],
    [/Open Find buyers/, "/find-buyers", "Find buyers"],
  ] as const) {
    await page.goto("/");
    await main.getByRole("link", { name }).first().click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
  }
});

test("a new workspace shows no jobs, sees nothing of another workspace, and can sign out", async ({ page }) => {
  await signIn(page, blank.email);
  await expect(page.getByRole("heading", { level: 2, name: "No jobs need you today" })).toBeVisible();
  await expect(page.getByText("No buyers yet.")).toBeVisible();
  await expect(page.locator("[data-count]")).toHaveCount(0);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
});

test("one draft is one job, and 390 px has no sideways scrolling", async ({ page }) => {
  const [company] = await add("companies", [{ workspace_id: blank.id, name: "Made-up", domain: `${randomUUID()}.example` }]);
  const [contact] = await add("contacts", [{ workspace_id: blank.id, company_id: company.id, source_url: "https://source.example" }]);
  await add("messages", [{ workspace_id: blank.id, contact_id: contact.id, subject: "Hi", body: "Hello" }]);
  await signIn(page, blank.email);
  await expect(page.getByRole("heading", { level: 2, name: "One job needs you today" })).toBeVisible();
  await page.context().clearCookies();

  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, full.email);
  await expect(page.getByRole("heading", { level: 2, name: "Three jobs need you today" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Find new buyers" })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.setViewportSize({ width: 390, height: await page.evaluate(() => document.documentElement.scrollHeight) });
  await page.screenshot({ path: "test-results/screens/today-full-390.png", fullPage: true });
});
