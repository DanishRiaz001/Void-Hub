import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const options = { auth: { persistSession: false } };
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const email = `settings-${randomBytes(6).toString("hex")}@test.example`;
const password = randomBytes(18).toString("base64url");

const secretNames = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "STOP_LINK_SECRET", "SERPER_API_KEY", "BRAVE_API_KEY", "ANTHROPIC_API_KEY", "AI_MODEL_SMALL", "AI_MODEL_WRITING"];
const madeUp: Record<string, string> = {
  ...Object.fromEntries(secretNames.map((name) => [name, `made-up-${randomBytes(24).toString("hex")}`])),
  SITE_URL: `https://${randomBytes(6).toString("hex")}.example`,
  TEST_INBOX: `inbox-${randomBytes(6).toString("hex")}@test.example`,
};
const nothing = {
  ...Object.fromEntries([...Object.keys(madeUp), "VERCEL_PROJECT_PRODUCTION_URL"].map((name) => [name, ""])),
  // The app needs this one to start at all; it is not one of the business settings this page shows as missing.
  STOP_LINK_SECRET: madeUp.STOP_LINK_SECRET,
};
const ready = "http://localhost:3102";
const bare = "http://localhost:3103";
const practice = "http://localhost:3104";

let userId = "";
let mine = "";
let other = "";
let state: Awaited<ReturnType<BrowserContext["storageState"]>>;
const servers: ChildProcess[] = [];

async function start(address: string, env: Record<string, string>) {
  servers.push(spawn("node_modules/.bin/next", ["start", "--port", new URL(address).port], {
    env: { ...process.env, USE_FAKES: "", ...env },
    stdio: "ignore",
  }));
  await expect.poll(() => fetch(`${address}/sign-in`).then((answer) => answer.status, () => 0), { timeout: 20_000 }).toBe(200);
}

async function newWorkspace(name: string) {
  const { data, error } = await admin.from("workspaces").insert({ name, is_test: false }).select("id").single();
  expect(error).toBeNull();
  return data!.id as string;
}

test.beforeAll(async ({ browser }) => {
  expect(new URL(url).hostname).toBe("127.0.0.1");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
  [mine, other] = [await newWorkspace("Throwaway"), await newWorkspace("Somebody else")];
  expect((await admin.from("members").insert({ workspace_id: mine, user_id: userId })).error).toBeNull();
  await Promise.all([start(ready, madeUp), start(bare, nothing), start(practice, { ...madeUp, USE_FAKES: "true" })]);

  const page = await browser.newPage();
  await page.goto(`${ready}/sign-in`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${ready}/`);
  state = await page.context().storageState();
  await page.close();
});
test.afterAll(async () => {
  for (const server of servers) server.kill();
  for (const id of [mine, other]) if (id) await admin.from("workspaces").delete().eq("id", id);
  if (userId) await admin.auth.admin.deleteUser(userId);
});

const sender = { sender_name: "Test Sender", postal_address: "1 Sample Street, Testville" };
const fresh = { is_test: false, send_mode: "off", daily_cap: 10, ...sender };

test.beforeEach(async ({ context }) => {
  await context.addCookies(state.cookies);
  expect((await admin.from("workspaces").update(fresh).in("id", [mine, other])).error).toBeNull();
  await admin.from("activity").delete().eq("workspace_id", mine);
});
test.afterEach(async () => {
  expect(await read(other)).toEqual(fresh);
});

async function read(id = mine) {
  const { data } = await admin.from("workspaces").select("is_test, send_mode, daily_cap, sender_name, postal_address").eq("id", id).single();
  return data!;
}
const mode = async () => (await read()).send_mode;
async function history() {
  const { data } = await admin.from("activity").select("action, detail").eq("workspace_id", mine).order("id");
  return data!;
}
const wordBox = (page: Page) => page.getByLabel("Type LIVE to turn it on");
const liveButton = (page: Page) => page.getByRole("button", { name: "Send to real buyers" });

test("the sender is empty at first, placeholders are refused, and real values are saved", async ({ page }) => {
  await admin.from("workspaces").update({ sender_name: null, postal_address: null }).eq("id", mine);
  await page.goto(`${ready}/settings`);
  await expect(page.getByLabel("Sender name")).toHaveValue("");
  await expect(page.getByLabel("Postal address")).toHaveValue("");
  await page.getByLabel("Sender name").fill("[YOUR NAME]");
  await page.getByLabel("Postal address").fill("5 Made-up Road, Sampletown");
  await page.getByRole("button", { name: "Save sender" }).click();
  await expect(page.getByText("Write the real words, with no brackets.")).toBeVisible();
  await expect(page.getByLabel("Postal address")).toHaveValue("5 Made-up Road, Sampletown");
  expect((await read()).sender_name).toBeNull();

  await page.getByLabel("Sender name").fill("Made-up Sender");
  await page.getByRole("button", { name: "Save sender" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Sender name")).toHaveValue("Made-up Sender");
  expect(await read()).toMatchObject({ sender_name: "Made-up Sender", postal_address: "5 Made-up Road, Sampletown" });
  expect(await history()).toEqual([{ action: "Sender name and address changed", detail: null }]);
});

test("a limit of 51 is refused, and 15 is saved and written in the history", async ({ page }) => {
  await page.goto(`${ready}/settings`);
  const limit = page.getByLabel("Emails in 24 hours");
  await limit.fill("51");
  await page.getByRole("button", { name: "Save limit" }).click();
  await expect(page.getByText("Enter a whole number from 1 to 50.")).toBeVisible();
  expect((await read()).daily_cap).toBe(10);
  await limit.fill("15");
  await page.getByRole("button", { name: "Save limit" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  expect((await read()).daily_cap).toBe(15);
  expect(await history()).toEqual([{ action: "Daily limit changed", detail: "From 10 to 15 emails a day." }]);
});

test("live needs exactly LIVE", async ({ page }) => {
  await page.goto(`${ready}/settings`);
  for (const word of ["", "live", "LIVE ", " LIVE"]) {
    await wordBox(page).fill(word);
    await Promise.all([page.waitForResponse((answer) => answer.request().method() === "POST"), liveButton(page).click()]);
    await expect(page.getByText("Type LIVE in capital letters")).toBeVisible();
    expect([word, await mode()]).toEqual([word, "off"]);
  }
  await wordBox(page).fill("LIVE");
  await liveButton(page).click();
  await expect(page.getByRole("heading", { name: "Live sending is on" })).toBeVisible();
  expect(await mode()).toBe("live");
  expect(await history()).toEqual([{ action: "Live sending turned on", detail: "Sending was off." }]);

  await page.getByRole("button", { name: "Stop all sending" }).click();
  await expect(page.getByRole("heading", { name: "Sending is off" })).toBeVisible();
  expect(await mode()).toBe("off");
});

test("a forged form without the word cannot go live", async ({ page }) => {
  await page.goto(`${ready}/settings`);
  const form = page.locator("form", { has: page.getByRole("button", { name: "Turn on test sending" }) });
  await form.locator("input[name=mode]").evaluate((input: HTMLInputElement) => (input.value = "live"));
  await form.getByRole("button").click();
  await expect(page.getByText("Type LIVE in capital letters")).toBeVisible();
  expect(await mode()).toBe("off");
});

test("an open page cannot go live after the workspace becomes a test one or loses its sender", async ({ page }) => {
  for (const [values, answer] of [
    [{ is_test: true }, "This is a test workspace."],
    [{ sender_name: null }, "Add the sender name."],
    [{ postal_address: null }, "Add the postal address."],
  ] as const) {
    await admin.from("workspaces").update(fresh).eq("id", mine);
    await page.goto(`${ready}/settings`);
    await wordBox(page).fill("LIVE");
    await admin.from("workspaces").update(values).eq("id", mine);
    await liveButton(page).click();
    await expect(page.getByText(answer)).toBeVisible();
    expect(await mode()).toBe("off");
  }
});

test("the signed-in user cannot go live by calling the database API", async () => {
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, options);
  expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
  expect((await client.from("workspaces").update({ send_mode: "live" }).eq("id", mine)).error?.code).toBe("42501");
  expect((await client.rpc("go_live", { p_workspace: mine, p_user: userId, p_word: "LIVE" })).error?.code).toBe("42501");
  expect(await mode()).toBe("off");
});

test("without mail settings live and test cannot be turned on, and the page says why", async ({ page }) => {
  await page.goto(`${bare}/settings`);
  await expect(page.getByText("The mailbox is not connected.")).toBeVisible();
  await expect(page.getByText("The test inbox is not set")).toBeVisible();
  await expect(wordBox(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Turn on test sending" })).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: /^Mailbox/ })).toContainText("Not connected");
});

test("the test email button uses the practice mailbox here, and practice can never go live", async ({ page }) => {
  await page.goto(`${practice}/settings`);
  await page.getByRole("button", { name: "Send one test email" }).click();
  await expect(page.getByText("no real email was sent")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Practice services are on." })).toBeVisible();
  await expect(wordBox(page)).toHaveCount(0);
  expect(await history()).toEqual([{ action: "Practice test email made", detail: null }]);
  await page.goto(`${bare}/settings`);
  await expect(page.getByRole("button", { name: "Send one test email" })).toHaveCount(0);
});

test("stop all sending works at once: an approved message cannot be claimed", async ({ page }) => {
  const make = async (workspace_id: string) => {
    const [company] = (await admin.from("companies").insert({ workspace_id, name: "Made-up", domain: `${randomUUID()}.example`, country: "US" }).select("id")).data!;
    const [contact] = (await admin.from("contacts").insert({ workspace_id, company_id: company.id, email: `buyer@${randomUUID()}.example`, source_url: "https://source.example" }).select("id")).data!;
    const { data, error } = await admin.from("messages")
      .insert({ workspace_id, contact_id: contact.id, subject: "Hi", body: "Hello", status: "approved", approved_by: userId }).select("id").single();
    expect(error).toBeNull();
    return data!.id as string;
  };
  const claim = async (id: string) => (await admin.rpc("claim_next_message", { p_workspace: id })).data as { id: string }[];

  await page.goto(`${ready}/settings`);
  await page.getByRole("button", { name: "Turn on test sending" }).click();
  await expect(page.getByRole("heading", { name: "Test sending is on" })).toBeVisible();
  await expect(page.getByText("Every email goes to the test inbox. No buyer gets anything.")).toBeVisible();
  const first = await make(mine);
  expect((await claim(mine)).map(({ id }) => id)).toEqual([first]);

  const second = await make(mine);
  await page.getByRole("button", { name: "Stop all sending" }).click();
  await expect(page.getByText("All sending is stopped.")).toBeVisible();
  expect(await claim(mine)).toEqual([]);
  expect((await admin.from("messages").select("status").eq("id", second).single()).data).toEqual({ status: "approved" });
  expect(await history()).toEqual([
    { action: "Test sending turned on", detail: "Sending was off." },
    { action: "Sending stopped", detail: "Sending was on test. Now it is off." },
  ]);
});

test("an email is blocked for good, can be found, and is not written in the history", async ({ page }) => {
  const names = Array.from({ length: 25 }, (_, index) => `person${index}@${randomUUID()}.example`);
  await admin.from("suppressions").insert([...names.map((item) => ({ workspace_id: mine, email: item })), { workspace_id: other, email: "hidden@other.example" }]);
  const blocked = `stop-${randomBytes(4).toString("hex")}@buyer.example`;

  await page.goto(`${ready}/settings`);
  await expect(page.getByText("Showing 8 of 25.")).toBeVisible();
  await page.getByLabel("Email to block").fill("not-an-email");
  await page.getByRole("button", { name: "Block an email" }).click();
  await expect(page.getByText("Enter one full email")).toBeVisible();
  await page.getByLabel("Email to block").fill(blocked.toUpperCase());
  await page.getByRole("button", { name: "Block an email" }).click();
  await expect(page.getByText("Blocked for good.")).toBeVisible();

  const list = page.getByRole("list", { name: "Blocked emails" });
  for (const [search, found] of [[blocked, [blocked]], [names[3], [names[3]]]] as const) {
    await page.getByLabel("Search blocked emails").fill(search);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list).toContainText(found[0]);
  }
  await page.getByLabel("Search blocked emails").fill("hidden@other.example");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("No blocked email matches.")).toBeVisible();
  await expect(page.getByRole("button", { name: /remove|unblock|delete/i })).toHaveCount(0);

  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, options);
  await client.auth.signInWithPassword({ email, password });
  expect((await client.from("suppressions").delete().eq("email", blocked)).error?.code).toBe("42501");
  expect((await client.from("suppressions").update({ email: "x@y.example" }).eq("email", blocked)).error?.code).toBe("42501");
  const { count } = await admin.from("suppressions").select("*", { count: "exact", head: true }).eq("workspace_id", mine).eq("email", blocked);
  expect(count).toBe(1);
  expect(await history()).toEqual([{ action: "Email blocked", detail: "Added by hand in Settings." }]);
});

test("no secret value reaches the browser", async ({ page }) => {
  const received: string[] = [];
  page.on("response", async (answer) => received.push(await answer.text().catch(() => "")));
  await page.goto(`${ready}/settings`);
  await expect(page.getByRole("listitem").filter({ hasText: /^Mailbox/ })).toContainText("Connected");
  await page.goto(`${ready}/`);
  await page.waitForLoadState("networkidle");
  const all = received.join("\n") + (await page.content());
  expect(all).toContain("Schibsted");
  const hidden: Record<string, string> = { ...madeUp, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY! };
  expect(Object.keys(hidden).filter((name) => all.includes(hidden[name]))).toEqual([]);
});

for (const [name, address, width] of [["ready", ready, 390], ["ready", ready, 1360], ["bare", bare, 390]] as const) {
  test(`${name} settings fit ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${address}/settings`);
    await page.getByText("Show the three steps").click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.setViewportSize({ width, height: await page.evaluate(() => document.documentElement.scrollHeight) });
    await page.screenshot({ path: `test-results/screens/settings-${name}-${width}-full.png`, fullPage: true });
  });
}
