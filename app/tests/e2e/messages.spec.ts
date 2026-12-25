import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const db = new pg.Pool({ connectionString: process.env.LOCAL_DB_URL, max: 3 });
const pictures = process.env.MESSAGES_PICTURES ?? "test-results/messages";
const users: string[] = [];
const workspaces: string[] = [];

type Row = Record<string, unknown>;
type Desk = { user: string; email: string; password: string; workspace: string; product: string };

const rows = async (sql: string, values: unknown[] = []): Promise<Row[]> => (await db.query(sql, values)).rows;
async function add(table: string, row: Row): Promise<string> {
  const { data, error } = await admin.from(table).insert(row).select("id").single();
  if (error) throw error;
  return data.id;
}
const messageRow = async (id: string) =>
  (await rows("select status, subject, body, approved_by, approved_hash, sent_at, error from messages where id = $1", [id]))[0];
const statusOf = async (id: string) => (await messageRow(id)).status;

async function newDesk(settings: Row = {}): Promise<Desk> {
  const email = `messages-${randomBytes(6).toString("hex")}@test.example`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const workspace = await add("workspaces", {
    name: "Messages test", is_test: true, send_mode: "test", sender_name: "Test Sender", postal_address: "1 Sample Street, Testville", ...settings,
  });
  workspaces.push(workspace);
  const joined = await admin.from("members").insert({ workspace_id: workspace, user_id: data.user.id });
  if (joined.error) throw joined.error;
  const product = await add("products", {
    workspace_id: workspace, name: "Sample hoodie", category: "clothing", description: "Made-up product", minimum_order: 50, lead_time_days: 25,
  });
  return { user: data.user.id, email, password, workspace, product };
}

async function newLead(desk: Desk, name: string, company: Row = {}, contact: Row = {}) {
  const domain = `${randomUUID()}.example`;
  const companyId = await add("companies", {
    workspace_id: desk.workspace, name, domain, country: "US", fit_score: 8, fit_reason: "They sell their own hoodies.",
    what_they_sell: "Heavy cotton hoodies for skaters.", offer_product_id: desk.product, ...company,
  });
  const contactId = await add("contacts", {
    workspace_id: desk.workspace, company_id: companyId, full_name: "Avery Sample", email: `buyer@${domain}`,
    source_url: `https://${domain}/contact`, ...contact,
  });
  return { company: companyId, contact: contactId, email: `buyer@${domain}` };
}
const newMessage = (desk: Desk, contact: string, extra: Row = {}) =>
  add("messages", { workspace_id: desk.workspace, contact_id: contact, product_id: desk.product, subject: "Hoodies for you", body: "Hello Avery,\n\nWe make hoodies.", ...extra });
const newReply = (desk: Desk, contact: string, label: string | null, extra: Row = {}) =>
  add("replies", { workspace_id: desk.workspace, contact_id: contact, provider_id: randomUUID(), body: "A reply", label, summary: `Summary for ${label}.`, ...extra });
async function setApproved(desk: Desk, id: string) {
  await rows("update messages set status = 'approved', approved_by = $2 where id = $1", [id, desk.user]);
}
async function setClaimed(desk: Desk, id: string, status: string, error: string | null = null) {
  await setApproved(desk, id);
  await rows("update messages set status = 'sending', claimed_at = now() where id = $1", [id]);
  await rows("update messages set status = $2, error = $3, sent_at = case when $2 = 'sent' then now() end where id = $1", [id, status, error]);
}

async function signIn(page: Page, { email, password }: Desk) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
}
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const picture = (page: Page, name: string) => page.screenshot({ path: `${pictures}/${name}.png`, fullPage: true });

test.beforeAll(() => {
  expect(new URL(url).hostname).toBe("127.0.0.1");
  expect(new URL(process.env.LOCAL_DB_URL!).hostname).toBe("127.0.0.1");
  mkdirSync(pictures, { recursive: true });
});
test.afterAll(async () => {
  await rows("delete from workspaces where id = any($1::uuid[])", [workspaces]);
  for (const id of users) await admin.auth.admin.deleteUser(id);
  await db.end();
});

test("edit, then approve, and an edit after that removes the approval", async ({ page }) => {
  const desk = await newDesk();
  const { contact, email } = await newLead(desk, "Kerb Test Co");
  const id = await newMessage(desk, contact);
  const other = await newMessage(desk, (await newLead(desk, "Mesa Test Goods")).contact);
  await signIn(page, desk);
  await page.goto("/messages");

  const panel = page.getByRole("region", { name: "Message", exact: true });
  await expect(panel.getByRole("heading", { name: "Kerb Test Co" })).toBeVisible();
  await expect(panel.getByText(`To Avery Sample, ${email}`)).toBeVisible();
  await expect(panel.getByText("First message. United States.")).toBeVisible();
  await expect(panel.getByText("1 Sample Street, Testville")).toBeVisible();
  await expect(panel.getByText("(a stop link made for this buyer)")).toBeVisible();
  const boxOf = (name: string) => page.getByLabel(name).evaluate((box) => ({ width: box.getBoundingClientRect().width, border: getComputedStyle(box).borderTopWidth }));
  expect(await boxOf("Your message")).toEqual(await boxOf("Subject"));
  await picture(page, "to-check-1360");

  await page.getByLabel("Your message").fill("Hello Avery,\n\nThese are my own words.");
  await expect(button(page, "Approve")).toBeDisabled();
  await expect(page.getByText("You changed the words. Save them first, then approve.")).toBeVisible();
  await picture(page, "unsaved");
  await button(page, "Save changes").click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(`/messages?message=${id}`);
  expect(await messageRow(id)).toMatchObject({ status: "draft", body: "Hello Avery,\n\nThese are my own words." });

  await button(page, "Approve").click();
  await expect(page.getByText("You approved these words.")).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Kerb Test Co" })).toBeVisible();
  await expect(page.getByText("Test mode is on. It goes to your test inbox only, never to the buyer.")).toBeVisible();
  expect(await messageRow(id)).toMatchObject({ status: "approved", approved_by: desk.user });
  expect(await statusOf(other)).toBe("draft");
  await picture(page, "approved");

  await page.getByLabel("Your message").fill("Hello Avery,\n\nChanged after approval.");
  await button(page, "Save changes").click();
  await expect(page.getByText("Saved. The words changed, so please approve them again.")).toBeVisible();
  expect(await messageRow(id)).toMatchObject({ status: "draft", approved_by: null, approved_hash: null });

  await button(page, "Approve").click();
  await button(page, "Take back to draft").click();
  await expect(page.getByText("This is a draft again.")).toBeVisible();
  expect(await statusOf(id)).toBe("draft");

  const history = await rows("select action, detail from activity where workspace_id = $1", [desk.workspace]);
  expect(history.map(({ action }) => action)).toContain("Message approved");
  expect(JSON.stringify(history)).not.toContain("my own words");
  expect(JSON.stringify(history)).not.toContain("@");
});

test("the email check shows a score and tips, goes out of date after a change, and never approves", async ({ page }) => {
  const desk = await newDesk();
  const checked = async (id: string, score: number, tips: string[]) => {
    await rows("update messages set check_score = $2, check_tips = $3, check_hash = text_hash, checked_at = now() where id = $1", [id, score, tips]);
    return id;
  };
  const weak = await checked(await newMessage(desk, (await newLead(desk, "Weak Words Co")).contact), 4, [
    "Name the product line you saw on their website.", "End with one easy question that they can answer in a few words.",
  ]);
  const strong = await checked(await newMessage(desk, (await newLead(desk, "Strong Words Co")).contact), 9, []);
  const never = await newMessage(desk, (await newLead(desk, "New Words Co")).contact);
  await signIn(page, desk);
  const list = page.getByRole("region", { name: "List" });
  const check = page.getByRole("region", { name: "Email check" });
  const nearButton = page.getByText("This message scores 4 of 10. You can still approve it, but it may win fewer replies.");
  const fits = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.goto(`/messages?message=${weak}`);
  await expect(list.getByRole("link")).toHaveCount(3);
  await expect(list.getByRole("link").nth(0)).toContainText("Weak, 4 of 10");
  await expect(list.getByRole("link").nth(1)).toContainText("Strong, 9 of 10");
  await expect(list.getByRole("link").nth(2)).not.toContainText("of 10");
  await expect(check).toContainText("Email check: Weak, 4 of 10");
  await expect(check.getByRole("listitem")).toHaveCount(2);
  await expect(nearButton).toBeVisible();
  await expect(button(page, "Approve")).toBeEnabled();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await fits();
    await picture(page, `email-check-${width}`);
  }
  await page.setViewportSize({ width: 1360, height: 900 });

  await page.getByLabel("Your message").fill("Hello Avery,\n\nYou sell hoodies for skaters. We make hoodies too.");
  await expect(check).toContainText("Not checked since you changed it");
  await expect(nearButton).toHaveCount(0);
  await button(page, "Save changes").click();
  await expect(button(page, "Check again")).toBeVisible();
  await picture(page, "email-check-old");
  await button(page, "Check again").click();
  await expect(check).toContainText(/Email check: Weak, [1-4] of 10/);
  await expect(check).toContainText("Make it a little longer.");
  expect(await messageRow(weak)).toMatchObject({ status: "draft", approved_by: null, body: "Hello Avery,\n\nYou sell hoodies for skaters. We make hoodies too." });

  await button(page, "Approve").click();
  await expect(page.getByText("You approved these words.")).toBeVisible();
  await expect(check).toHaveCount(0);

  await page.goto(`/messages?message=${strong}`);
  await expect(check).toContainText("Email check: Strong, 9 of 10");
  await expect(page.getByText("You can still approve it, but")).toHaveCount(0);
  await page.goto(`/messages?message=${never}`);
  await expect(check).toContainText("Not checked yet");
  await button(page, "Check this message").click();
  await expect(check).toContainText(/of 10/);
  expect(await rows("select status from messages where id = any($1::uuid[])", [[strong, never]])).toEqual([{ status: "draft" }, { status: "draft" }]);
});

test("two tabs with different words: the old tab cannot approve or overwrite", async ({ page, context }) => {
  const desk = await newDesk();
  const id = await newMessage(desk, (await newLead(desk, "Kerb Test Co")).contact);
  await signIn(page, desk);
  await page.goto(`/messages?message=${id}`);
  const second = await context.newPage();
  await second.goto(`/messages?message=${id}`);
  await second.getByLabel("Your message").fill("Words from the second tab.");
  await button(second, "Save changes").click();
  await expect(second.getByText("Saved.", { exact: true })).toBeVisible();

  await button(page, "Approve").click();
  await expect(page.getByText("The words changed since you opened this message.")).toBeVisible();
  await expect(page.getByLabel("Your message")).toHaveValue("Words from the second tab.");
  expect(await statusOf(id)).toBe("draft");

  await second.getByLabel("Your message").fill("Third version.");
  await button(second, "Save changes").click();
  await expect.poll(async () => (await messageRow(id)).body).toBe("Third version.");
  await page.getByLabel("Your message").fill("My words that must not get lost.");
  await button(page, "Save changes").click();
  await expect(page.getByRole("heading", { name: "Your words were not saved" })).toBeVisible();
  await expect(page.getByText("My words that must not get lost.")).toBeVisible();
  await expect(page.getByLabel("Your message")).toHaveValue("Third version.");
  await picture(page, "changed-elsewhere");
  expect((await messageRow(id)).body).toBe("Third version.");

  await button(page, "Approve").click();
  await expect(page.getByText("You approved these words.")).toBeVisible();
  expect(await messageRow(id)).toMatchObject({ status: "approved", body: "Third version." });
});

test("a placeholder blocks approval until it is filled in", async ({ page }) => {
  const desk = await newDesk();
  const id = await newMessage(desk, (await newLead(desk, "Kerb Test Co")).contact, { body: "Our price is [YOUR PRICE] per piece." });
  await signIn(page, desk);
  await page.goto(`/messages?message=${id}`);
  await expect(page.getByText("Fill in [YOUR PRICE] first.")).toBeVisible();
  await expect(button(page, "Approve")).toBeDisabled();
  await picture(page, "placeholder");
  await page.getByLabel("Your message").fill("Our price is USD 18 per piece.");
  await button(page, "Save changes").click();
  await button(page, "Approve").click();
  await expect(page.getByText("You approved these words.")).toBeVisible();
});

test("rewriting removes the approval and keeps a missing price as a placeholder", async ({ page }) => {
  const desk = await newDesk();
  const id = await newMessage(desk, (await newLead(desk, "Kerb Test Co")).contact);
  const noFacts = await newMessage(desk, (await newLead(desk, "No Facts Test Co", { what_they_sell: null })).contact);
  await setApproved(desk, id);
  await signIn(page, desk);
  await page.goto(`/messages?message=${id}`);
  await button(page, "Rewrite with AI").click();
  await expect(page.getByText("AI wrote a new version.")).toBeVisible();
  await expect(page.getByLabel("Your message")).toHaveValue(/\[YOUR PRICE\]/);
  await expect(button(page, "Approve")).toBeDisabled();
  expect(await messageRow(id)).toMatchObject({ status: "draft", approved_by: null });

  await page.goto(`/messages?message=${noFacts}`);
  await button(page, "Rewrite with AI").click();
  await expect(page.getByText("We have no facts from this buyer's website")).toBeVisible();
  expect((await messageRow(noFacts)).body).toBe("Hello Avery,\n\nWe make hoodies.");
});

test("approve 3 and skip 1 leaves exactly 3 to send", async ({ page }) => {
  const desk = await newDesk();
  const ids: string[] = [];
  for (const name of ["One", "Two", "Three", "Four"]) ids.push(await newMessage(desk, (await newLead(desk, `${name} Test Co`)).contact));
  await signIn(page, desk);
  await page.goto("/messages");
  await expect(page.getByRole("link", { name: "To check: 4" })).toBeVisible();
  for (const [index, id] of ids.entries()) {
    await button(page, index === 1 ? "Skip" : "Approve").click();
    await expect.poll(() => statusOf(id)).toBe(index === 1 ? "cancelled" : "approved");
    if (index < 3) {
      await page.getByRole("link", { name: "Next message to check" }).click();
      await expect(page).toHaveURL(`/messages?message=${ids[index + 1]}`);
      await expect(button(page, "Approve")).toBeEnabled();
    }
  }
  await expect(page.getByRole("link", { name: "To check: 0" })).toBeVisible();

  const claimed: string[] = [];
  for (let turn = 0; turn < 5; turn++) {
    const { data, error } = await admin.rpc("claim_next_message", { p_workspace: desk.workspace });
    expect(error).toBeNull();
    claimed.push(...(data as { id: string }[]).map(({ id }) => id));
  }
  expect(claimed.sort()).toEqual([ids[0], ids[2], ids[3]].sort());
  expect(await rows("select status, count(*)::int as total from messages where workspace_id = $1 group by status order by status", [desk.workspace]))
    .toEqual([{ status: "cancelled", total: 1 }, { status: "sending", total: 3 }]);
});

test("an approved message says honestly why it is waiting, and one button stops all sending", async ({ page }) => {
  const desk = await newDesk({ sender_name: null, daily_cap: 0 });
  const suit = await add("products", { workspace_id: desk.workspace, name: "Test suit", category: "motorbike", certificate_needed: true });
  const canada = await newMessage(desk, (await newLead(desk, "Maple Test Co", { country: "CA" })).contact, { product_id: suit });
  const germany = await newMessage(desk, (await newLead(desk, "Laterne Test Co", { country: "DE" })).contact);
  const later = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
  const planned = await newMessage(desk, (await newLead(desk, "Later Test Co")).contact, { send_after: later });
  for (const id of [canada, germany, planned]) await setApproved(desk, id);
  await signIn(page, desk);

  await page.goto(`/messages?message=${canada}`);
  await expect(page.getByText("Canada needs permission first.")).toBeVisible();
  await expect(page.getByText("The product needs a certificate.")).toBeVisible();
  await expect(page.getByText("Your sender name is missing.")).toBeVisible();
  await expect(page.getByText("The limit of 0 emails in 24 hours is reached.")).toBeVisible();
  await expect(page.getByText("Sending is off. Nothing leaves until it is on again.")).toHaveCount(0);

  await button(page, "Stop all sending").click();
  await expect(page.getByText("All sending is stopped.")).toBeVisible();
  await expect(page.getByText("Sending is off. Nothing leaves until it is on again.")).toBeVisible();
  await expect(button(page, "Stop all sending")).toHaveCount(0);
  expect(await rows("select send_mode from workspaces where id = $1", [desk.workspace])).toEqual([{ send_mode: "off" }]);
  await picture(page, "waiting-reasons");

  await page.goto(`/messages?message=${germany}`);
  await expect(page.getByText("We do not write first to buyers in Germany, so this is never sent.")).toBeVisible();
  await page.goto(`/messages?message=${planned}`);
  await expect(page.getByText(/It is planned for .* Pakistan time\./)).toBeVisible();
  const { data } = await admin.rpc("claim_next_message", { p_workspace: desk.workspace });
  expect(data).toEqual([]);
});

test("not sure if sent: the owner decides both ways, and a failed one can go back to draft", async ({ page }) => {
  const desk = await newDesk();
  const wasSent = await newLead(desk, "Sent Test Co");
  const sent = await newMessage(desk, wasSent.contact);
  const notSent = await newMessage(desk, (await newLead(desk, "Lost Test Co")).contact);
  for (const id of [sent, notSent]) await setClaimed(desk, id, "needs_check");
  await signIn(page, desk);

  await page.goto(`/messages?message=${sent}`);
  await expect(page.getByText("We do not know if this was sent. Look in your mailbox.")).toBeVisible();
  await expect(button(page, "Approve")).toHaveCount(0);
  await picture(page, "needs-check");
  await button(page, "It was sent").click();
  await expect(page.getByText("Saved as sent.")).toBeVisible();
  const row = await messageRow(sent);
  expect(row.status).toBe("sent");
  expect(row.sent_at).not.toBeNull();
  expect(await rows("select status from companies where id = $1", [wasSent.company])).toEqual([{ status: "contacted" }]);

  await page.goto(`/messages?message=${notSent}`);
  await button(page, "It was not sent").click();
  await expect(page.getByText("This message was not sent.")).toBeVisible();
  expect(await statusOf(notSent)).toBe("failed");
  await button(page, "Put back to draft").click();
  await expect(button(page, "Approve")).toBeEnabled();
  expect(await messageRow(notSent)).toMatchObject({ status: "draft", approved_by: null, error: null });
});

test("six replies land in the right place, and unsafe text stays plain text", async ({ page }) => {
  const desk = await newDesk();
  const labels = ["interested", "question", "later", "not_interested", "stop", "auto_reply"];
  const names: Record<string, string> = {
    interested: "Interested", question: "Question", later: "Later", not_interested: "Not interested", stop: "Asked to stop", auto_reply: "Automatic reply",
  };
  const made: Record<string, { reply: string; followUp: string; lead: Awaited<ReturnType<typeof newLead>> }> = {};
  for (const [index, label] of labels.entries()) {
    const lead = await newLead(desk, `Buyer ${label}`, {}, { phone: "+1 503 555 0142" });
    await setClaimed(desk, await newMessage(desk, lead.contact), "sent");
    const followUp = await newMessage(desk, lead.contact, { step: 2 });
    const reply = await newReply(desk, lead.contact, label, {
      received_at: new Date(Date.now() - (labels.length - index) * 60_000).toISOString(),
      body: label === "question" ? '<img src=x onerror="window.hacked = 1"> See https://bad.example/link' : `Body for ${label}`,
    });
    made[label] = { reply, followUp, lead };
  }
  await signIn(page, desk);
  await page.goto("/messages?tab=replies");
  const list = page.getByRole("region", { name: "List" });
  await expect(page.getByRole("link", { name: "Replies: 4" })).toBeVisible();
  await expect(list.getByRole("link")).toHaveCount(6);
  await expect(list.getByRole("link").first()).toContainText("Automatic reply");
  for (const label of labels) {
    await expect(list.getByRole("link").filter({ hasText: `Buyer ${label}` }).last()).toContainText(`Summary for ${label}.`);
    await page.goto(`/messages?tab=replies&reply=${made[label].reply}`);
    await expect(page.getByText(`${names[label]}. United States.`)).toBeVisible();
    await expect(page.getByRole("link", { name: "Open WhatsApp" })).toHaveCount(label === "stop" || label === "auto_reply" ? 0 : 1);
    await expect(button(page, "Write an answer with AI")).toHaveCount(label === "stop" || label === "auto_reply" ? 0 : 1);
    expect(await statusOf(made[label].followUp)).toBe(label === "auto_reply" ? "draft" : "cancelled");
  }

  await page.goto(`/messages?tab=replies&reply=${made.question.reply}`);
  const talk = page.getByRole("region", { name: "The conversation" });
  await expect(talk.getByText('<img src=x onerror="window.hacked = 1"> See https://bad.example/link')).toBeVisible();
  await expect(talk.locator("a, img")).toHaveCount(0);
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);

  await button(page, "Write an answer with AI").click();
  await expect(page.getByRole("textbox", { name: "Your answer" })).toHaveValue(/\[YOUR PRICE\]/);
  await expect(button(page, "Approve")).toBeDisabled();
  await page.getByRole("textbox", { name: "Your answer" }).fill("Hello Avery, the price is USD 18 for 150 pieces.");
  await button(page, "Save changes").click();
  await button(page, "Approve").click();
  await expect(page.getByText("You approved these words.")).toBeVisible();
  await picture(page, "reply-1360");
  expect(await rows("select kind, status from messages where contact_id = $1 and kind = 'reply'", [made.question.lead.contact])).toEqual([
    { kind: "reply", status: "approved" },
  ]);

  await button(page, "Mark as handled").click();
  await expect(page.getByRole("link", { name: "Replies: 3" })).toBeVisible();
  await button(page, "Open again").click();
  await expect(page.getByRole("link", { name: "Replies: 4" })).toBeVisible();
});

test("a wrong label can change, but a stop is for good", async ({ page }) => {
  const desk = await newDesk();
  const lead = await newLead(desk, "Kerb Test Co");
  const reply = await newReply(desk, lead.contact, "question");
  const answer = await newMessage(desk, lead.contact, { kind: "reply" });
  await signIn(page, desk);
  await page.goto(`/messages?tab=replies&reply=${reply}`);
  await page.getByLabel("Label").selectOption("later");
  await button(page, "Change label").click();
  await expect(page.getByText("The label is now Later.")).toBeVisible();

  await page.getByLabel("Label").selectOption("stop");
  await expect(page.getByText("You cannot undo this.")).toBeVisible();
  await picture(page, "stop-question");
  await button(page, "Yes, stop for good").click();
  await expect(page.getByText("Do not contact. We never write to this buyer again.")).toBeVisible();
  await expect(page.getByLabel("Label")).toHaveCount(0);
  expect(await rows("select email from suppressions where workspace_id = $1", [desk.workspace])).toEqual([{ email: lead.email }]);
  expect(await rows("select status from companies where id = $1", [lead.company])).toEqual([{ status: "stopped" }]);
  expect(await statusOf(answer)).toBe("cancelled");

  await rows("update replies set label = 'interested' where id = $1", [reply]);
  expect(await rows("select label from replies where id = $1", [reply])).toEqual([{ label: "stop" }]);
});

test("another workspace's message cannot be reached by address or by action", async ({ page }) => {
  const [mine, theirs] = [await newDesk(), await newDesk()];
  const own = await newMessage(mine, (await newLead(mine, "My Test Co")).contact);
  const foreignLead = await newLead(theirs, "Secret Test Co");
  const foreign = await newMessage(theirs, foreignLead.contact);
  const foreignReply = await newReply(theirs, (await newLead(theirs, "Secret Reply Co")).contact, "question");
  await signIn(page, mine);
  for (const address of [`?message=${foreign}`, `?company=${foreignLead.company}`, `?tab=replies&reply=${foreignReply}`, "?message=not-an-id"]) {
    await page.goto(`/messages${address}`);
    await expect(page.getByText(/This (message|reply) was not found\./)).toBeVisible();
    await expect(page.getByText(/Secret/)).toHaveCount(0);
  }

  await page.goto(`/messages?message=${own}`);
  let swapped = 0;
  await page.route("**/messages**", async (route) => {
    const request = route.request();
    const body = request.postData();
    if (request.method() !== "POST" || !body?.includes(own)) return route.continue();
    swapped += 1;
    await route.continue({ postData: body.replaceAll(own, foreign) });
  });
  for (const name of ["Approve", "Skip", "Rewrite with AI"]) {
    await button(page, name).click();
    await expect(page.getByText("This message was not found. It may have been removed.")).toBeVisible();
  }
  expect(swapped).toBe(3);
  expect(await messageRow(foreign)).toMatchObject({ status: "draft", body: "Hello Avery,\n\nWe make hoodies." });
  expect(await statusOf(own)).toBe("draft");
});

test("links from a lead open its message, or offer to write the first one", async ({ page }) => {
  const desk = await newDesk();
  const withDraft = await newLead(desk, "Draft Test Co");
  await newMessage(desk, (await newLead(desk, "Older Test Co")).contact);
  await newMessage(desk, withDraft.contact);
  const empty = await newLead(desk, "Empty Test Co");
  const weak = await newLead(desk, "Weak Test Co", { fit_score: 3 });
  await signIn(page, desk);
  await page.goto(`/messages?company=${withDraft.company}`);
  await expect(page.getByRole("heading", { name: "Draft Test Co" })).toBeVisible();
  await page.goto(`/messages?company=${weak.company}`);
  await expect(page.getByRole("heading", { name: "No message for Weak Test Co yet." })).toBeVisible();
  await expect(button(page, "Write a first message")).toHaveCount(0);
  await page.goto(`/messages?company=${empty.company}`);
  await button(page, "Write a first message").click();
  await expect(page.getByLabel("Your message")).toHaveValue(/Pakistan/);
  expect(await rows("select status from messages where contact_id = $1", [empty.contact])).toEqual([{ status: "draft" }]);
});

test("on a phone the list comes first, then the message, and the keyboard can do everything", async ({ page }) => {
  const desk = await newDesk();
  const id = await newMessage(desk, (await newLead(desk, "Kerb Test Co")).contact);
  const replied = await newLead(desk, "Reply Test Co");
  await newReply(desk, replied.contact, "question", { body: "What is the price for 150?" });
  await signIn(page, desk);
  await page.setViewportSize({ width: 390, height: 844 });
  const fits = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.goto("/messages");
  await expect(page.getByRole("region", { name: "List" }).getByRole("link", { name: /Kerb Test Co/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Message", exact: true })).toBeHidden();
  await fits();
  await picture(page, "phone-list");
  await page.getByRole("region", { name: "List" }).getByRole("link", { name: /Kerb Test Co/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/messages?message=${id}`);
  await expect(page.getByRole("region", { name: "List" })).toBeHidden();
  await fits();
  await picture(page, "phone-message");

  await page.getByLabel("Your message").focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Typed by keyboard.");
  await page.keyboard.press("Tab");
  await expect(button(page, "Save changes")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await button(page, "Approve").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("You approved these words.")).toBeVisible();
  await expect(page.getByText("Approved.", { exact: true })).toBeFocused();
  expect(await messageRow(id)).toMatchObject({ status: "approved", body: "Typed by keyboard." });

  await page.getByRole("link", { name: "Back to all messages" }).click();
  await expect(page.getByRole("region", { name: "List" })).toBeVisible();
  await page.goto("/messages?tab=replies");
  await page.getByRole("link", { name: /Reply Test Co/ }).click();
  await expect(page.getByText("What is the price for 150?")).toBeVisible();
  await fits();
  await picture(page, "phone-reply");
});
