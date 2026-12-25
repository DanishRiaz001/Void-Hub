import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const shots = "test-results/import-and-stop";
const email = `stop-${randomBytes(6).toString("hex")}@test.example`;
const password = randomBytes(18).toString("base64url");
let userId = "";
const workspaces: string[] = [];

// Written out here because lib/stop-link may only be loaded by the server.
function tokenFor(kind: "m" | "c", id: string, workspace: string) {
  const content = `v1.${kind}.${id}.${workspace}`;
  return `${content}.${createHmac("sha256", process.env.STOP_LINK_SECRET!).update(`stop-link:${content}`).digest("base64url")}`;
}

async function must<Data>(query: PromiseLike<{ data: Data; error: { message: string } | null }>): Promise<NonNullable<Data>> {
  const { data, error } = await query;
  expect(error).toBeNull();
  return data!;
}

async function newWorkspace(): Promise<string> {
  const { id } = await must(
    admin.from("workspaces")
      .insert({ name: "Stop test", is_test: true, send_mode: "test", sender_name: "Test Sender", postal_address: "1 Sample Street" })
      .select("id").single(),
  );
  workspaces.push(id);
  await must(admin.from("members").insert({ workspace_id: id, user_id: userId }).select());
  return id;
}

async function newLead(workspace: string, buyer: string | null) {
  const company = await must(
    admin.from("companies").insert({ workspace_id: workspace, name: "Secret Company", domain: `${randomUUID()}.example`, country: "US" }).select("id").single(),
  );
  const contact = await must(
    admin.from("contacts")
      .insert({ workspace_id: workspace, company_id: company.id, full_name: "Private Person", email: buyer, source_url: "https://source.example" })
      .select("id").single(),
  );
  const message = await must(
    admin.from("messages")
      .insert({ workspace_id: workspace, contact_id: contact.id, subject: "Hello", body: "Made-up text", status: "approved", approved_by: userId })
      .select("id").single(),
  );
  return { company: company.id as string, contact: contact.id as string, message: message.id as string };
}

const newBuyer = () => `buyer-${randomUUID()}@shop.example`;
const blocked = async (workspace: string) =>
  (await must(admin.from("suppressions").select("email").eq("workspace_id", workspace))).map((row) => row.email as string).sort();
const messageStatus = async (id: string) => (await must(admin.from("messages").select("status").eq("id", id).single())).status;
const companyStatus = async (id: string) => (await must(admin.from("companies").select("status").eq("id", id).single())).status;
const claim = async (workspace: string) =>
  (await must(admin.rpc("claim_next_message", { p_workspace: workspace }))).map((row: { id: string }) => row.id);
const oneClick = (request: APIRequestContext, token: string) =>
  request.post(`/api/stop/${token}`, { form: { "List-Unsubscribe": "One-Click" }, maxRedirects: 0 });

test.beforeAll(async () => {
  expect(new URL(url).hostname).toBe("127.0.0.1");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
});
test.afterAll(async () => {
  await admin.from("workspaces").delete().in("id", workspaces);
  await admin.auth.admin.deleteUser(userId);
});

test("opening the link changes nothing, and the button blocks the address in this workspace only", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const [mine, theirs] = [await newWorkspace(), await newWorkspace()];
  const buyer = newBuyer();
  const lead = await newLead(mine, buyer);
  const elsewhere = await newLead(theirs, buyer);
  const link = `/stop/${tokenFor("m", lead.message, mine)}`;

  const opened = await page.goto(link);
  const headers = opened!.headers();
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["x-robots-tag"]).toContain("noindex");
  expect(headers["cache-control"]).toContain("no-store");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
  await expect(page.getByRole("button")).toHaveCount(1);
  const html = await page.content();
  for (const secret of [buyer, "Secret Company", "Private Person"]) expect(html).not.toContain(secret);
  await page.screenshot({ path: `${shots}/stop-open-phone.png` });

  for (let i = 0; i < 3; i++) await request.get(link);
  await request.head(link);
  expect((await request.get(`/api${link}`, { maxRedirects: 0 })).status()).toBe(405);
  expect(await blocked(mine)).toEqual([]);
  expect(await messageStatus(lead.message)).toBe("approved");

  await page.getByRole("button", { name: "Stop emails" }).click();
  await expect(page.getByRole("heading", { name: "Done" })).toBeVisible();
  await expect(page).toHaveURL(link);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: `${shots}/stop-done-phone.png` });
  expect(await blocked(mine)).toEqual([buyer]);
  expect(await messageStatus(lead.message)).toBe("cancelled");
  expect(await claim(mine)).toEqual([]);

  expect(await blocked(theirs)).toEqual([]);
  expect(await claim(theirs)).toEqual([elsewhere.message]);
  const history = await must(admin.from("activity").select("action, detail").eq("workspace_id", mine));
  expect(history.map(({ action }) => action)).toEqual(["Pressed the stop link"]);
  expect(JSON.stringify(history)).not.toContain(buyer);
});

test("the button works without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const workspace = await newWorkspace();
  const buyer = newBuyer();
  const lead = await newLead(workspace, buyer);
  await page.goto(`/stop/${tokenFor("c", lead.contact, workspace)}`);
  await page.getByRole("button", { name: "Stop emails" }).click();
  await expect(page.getByRole("heading", { name: "Done" })).toBeVisible();
  expect(await blocked(workspace)).toEqual([buyer]);
  await context.close();
});

test("a mail program's one-click works, also twice and at the same time", async ({ request }) => {
  const workspace = await newWorkspace();
  const buyer = newBuyer();
  const lead = await newLead(workspace, buyer);
  const token = tokenFor("m", lead.message, workspace);
  const answers = await Promise.all([oneClick(request, token), oneClick(request, token)]);
  answers.push(await oneClick(request, token));
  expect(answers.map((answer) => answer.status())).toEqual([200, 200, 200]);
  expect(await blocked(workspace)).toEqual([buyer]);
  expect(await claim(workspace)).toEqual([]);
});

test("a changed or unknown link is refused with one safe message", async ({ page, request }) => {
  const [mine, theirs] = [await newWorkspace(), await newWorkspace()];
  const lead = await newLead(mine, newBuyer());
  const token = tokenFor("m", lead.message, mine);
  const flipped = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
  for (const bad of [flipped, token.replace(mine, theirs), "rubbish", `${token}%0A`]) {
    expect((await oneClick(request, bad)).status()).toBe(400);
    await page.goto(`/stop/${bad}`);
    await expect(page.getByRole("heading", { name: "This link does not work" })).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
  }
  await page.screenshot({ path: `${shots}/stop-refused.png` });

  // Signed correctly, but the message is in another workspace.
  await oneClick(request, tokenFor("m", lead.message, theirs));
  await page.goto(`/stop/${tokenFor("m", lead.message, theirs)}`);
  await expect(page.getByRole("heading", { name: "We do not have your details any more" })).toBeVisible();
  expect(await blocked(mine)).toEqual([]);
  expect(await blocked(theirs)).toEqual([]);
  expect(await messageStatus(lead.message)).toBe("approved");
});

test("an older address is blocked too, and a contact without an email stops the company", async ({ request }) => {
  const workspace = await newWorkspace();
  const [before, after] = [newBuyer(), newBuyer()];
  const lead = await newLead(workspace, before);
  await must(admin.from("contacts").update({ email: after }).eq("id", lead.contact).select());
  expect((await oneClick(request, tokenFor("m", lead.message, workspace))).status()).toBe(200);
  expect(await blocked(workspace)).toEqual([before, after].sort());

  const noEmail = await newLead(workspace, null);
  expect((await oneClick(request, tokenFor("m", noEmail.message, workspace))).status()).toBe(200);
  expect(await companyStatus(noEmail.company)).toBe("stopped");

  const deleted = await newLead(workspace, newBuyer());
  await must(admin.from("contacts").delete().eq("id", deleted.contact).select());
  const answer = await oneClick(request, tokenFor("c", deleted.contact, workspace));
  expect(answer.status()).toBe(200);
  expect(await answer.text()).toContain("do not have your details");
});

test("a signed-in person can use the link, and near-miss addresses stay closed", async ({ page, request }) => {
  const workspace = await newWorkspace();
  const lead = await newLead(workspace, newBuyer());
  const token = tokenFor("m", lead.message, workspace);
  for (const path of ["/stop", "/stop/a/b", "/stops/a", "/api/stop", "/api/stop/a/b", "/leads/import", "/leads/import/export"]) {
    const answer = await request.get(path, { maxRedirects: 0 });
    expect(answer.status(), path).toBe(307);
    expect(answer.headers().location, path).toContain("/sign-in");
  }
  const action = await request.post(`/stop/${token}`, { headers: { "Next-Action": "0".repeat(42) }, data: "[]", maxRedirects: 0 });
  expect(action.status()).toBe(307);

  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto(`/stop/${token}`);
  await page.getByRole("button", { name: "Stop emails" }).click();
  await expect(page.getByRole("heading", { name: "Done" })).toBeVisible();
});
