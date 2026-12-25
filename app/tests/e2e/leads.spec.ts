import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const db = new pg.Pool({ connectionString: process.env.LOCAL_DB_URL, max: 2 });
const pictures = process.env.LEADS_PICTURES ?? "test-results/leads-pictures";
const run = randomBytes(5).toString("hex");

type Person = { id: string; email: string; password: string; workspace: string; client: SupabaseClient };
let owner: Person;
let stranger: Person;
let homeless: Person;

async function newPerson(name: string, withWorkspace = true): Promise<Person> {
  const email = `leads-${name}-${run}@test.example`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  let workspace = "";
  if (withWorkspace) {
    workspace = await add("workspaces", { name: "Leads test", is_test: true, send_mode: "test", sender_name: "Test Sender", postal_address: "1 Sample Street" });
    const joined = await admin.from("members").insert({ workspace_id: workspace, user_id: data.user.id });
    if (joined.error) throw joined.error;
  }
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, options);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return { id: data.user.id, email, password, workspace, client };
}

async function add(table: string, row: Record<string, unknown>): Promise<string> {
  const { data, error } = await admin.from(table).insert(row).select("id").single();
  if (error) throw error;
  return data.id;
}

async function newLead(workspace: string, company: Record<string, unknown> = {}, contact: Record<string, unknown> = {}) {
  const domain = `${randomUUID()}.example`;
  const companyId = await add("companies", { workspace_id: workspace, name: "Made-up Company", domain, country: "US", ...company });
  const contactId = await add("contacts", {
    workspace_id: workspace, company_id: companyId, email: `buyer@${domain}`, source_url: `https://${domain}/contact`, ...contact,
  });
  return { company: companyId, contact: contactId, email: `buyer@${domain}` };
}

const newMessage = (workspace: string, contact: string, step = 1) =>
  add("messages", { workspace_id: workspace, contact_id: contact, step, subject: "Hello", body: "A short message" });
const approve = (client: SupabaseClient, message: string) =>
  client.from("messages").update({ status: "approved", approved_by: owner.id }).eq("id", message).select("status");
const valueOf = async (sql: string, values: unknown[]) => Object.values((await db.query(sql, values)).rows[0] ?? {})[0];

async function signIn(page: Page, { email, password }: Person) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
}
const picture = (page: Page, name: string) => page.screenshot({ path: `${pictures}/${name}.png`, fullPage: true });
const noSidewaysScroll = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

test.beforeAll(async () => {
  expect(new URL(url).hostname).toBe("127.0.0.1");
  expect(new URL(process.env.LOCAL_DB_URL!).hostname).toBe("127.0.0.1");
  mkdirSync(pictures, { recursive: true });
  owner = await newPerson("owner");
  stranger = await newPerson("stranger");
  homeless = await newPerson("homeless", false);
});
test.afterAll(async () => {
  for (const person of [owner, stranger, homeless]) {
    if (!person) continue;
    if (person.workspace) await admin.from("workspaces").delete().eq("id", person.workspace);
    await admin.auth.admin.deleteUser(person.id);
  }
  await db.end();
});

test("F: add a lead, find it by owner name, filter by status, change the phone and see it in the history", async ({ page }) => {
  await signIn(page, owner);
  await page.goto("/leads");
  await expect(page.getByText("No leads yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Import a file" })).toHaveAttribute("href", "/leads/import");
  await page.getByRole("link", { name: "Add a lead" }).click();

  await page.getByLabel("Company", { exact: true }).fill("Northline Supply");
  await page.getByLabel("Website").fill(`https://www.northline-${run}.example/shop`);
  await page.getByLabel("Country").selectOption("US");
  await page.getByLabel("City").fill("Austin");
  await page.getByLabel("Buyer type").fill("Clothing brand");
  await page.getByLabel("Contact name").fill("Dana Whitlock");
  await page.getByLabel("Role").fill("Founder");
  await page.getByLabel("Email").fill(`Dana@northline-${run}.example`);
  await page.getByLabel("Phone").fill("+1 555 0142");
  await page.getByLabel("Social link").fill("@northline.example");
  await page.getByRole("button", { name: "Save lead" }).click();
  await expect(page.getByText("Write where you found them.")).toBeVisible();
  await expect(page.getByLabel("Contact name")).toHaveValue("Dana Whitlock");
  await expect(page.getByLabel("Country")).toHaveValue("US");
  await picture(page, "add-lead-error-1280");
  await page.getByLabel("Where you found them").fill(`https://northline-${run}.example/contact`);
  await page.getByRole("button", { name: "Save lead" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Northline Supply" })).toBeVisible();
  const leadUrl = page.url();
  for (const text of ["Dana Whitlock", "Founder", `dana@northline-${run}.example`, "+1 555 0142", "@northline.example", "Austin", "United States", "Yes, United States", "Lead added by hand"]) {
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  }

  await page.goto("/leads/new");
  await page.getByLabel("Company", { exact: true }).fill("Northline again");
  await page.getByLabel("Website").fill(`northline-${run}.example`);
  await page.getByLabel("Where you found them").fill("Trade fair");
  await page.getByRole("button", { name: "Save lead" }).click();
  await expect(page.getByText("You already have a lead with this website.")).toBeVisible();
  await page.getByRole("link", { name: "Open Northline Supply" }).click();
  await expect(page).toHaveURL(leadUrl);

  await newLead(owner.workspace, { name: "Kerb & Co", city: "Los Angeles", status: "contacted" }, { full_name: "Luis Ortega" });
  await page.goto("/leads");
  await page.getByLabel("Search leads").fill("whitl");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/leads\?q=whitl/);
  await expect(page.getByRole("link", { name: "Northline Supply" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Kerb & Co" })).toHaveCount(0);

  await page.goto("/leads");
  await page.getByRole("link", { name: "Contacted" }).click();
  await expect(page).toHaveURL("/leads?status=contacted");
  await expect(page.getByRole("link", { name: "Kerb & Co" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Northline Supply" })).toHaveCount(0);

  await page.goto(leadUrl);
  await page.getByRole("link", { name: "Edit Dana Whitlock" }).click();
  await page.getByLabel("Phone").fill("+1 555 0199");
  await page.getByRole("button", { name: "Save contact" }).click();
  await expect(page).toHaveURL(leadUrl);
  await expect(page.getByText("Phone changed")).toBeVisible();
  await expect(page.getByText("Dana Whitlock. From +1 555 0142 to +1 555 0199")).toBeVisible();
  await picture(page, "one-lead-1280");
});

test("F: search takes every sign as plain text, and long lists have pages", async ({ page }) => {
  const strange = `50% *Off*, (The "Best") \\ Shop_${run}`;
  await newLead(owner.workspace, { name: strange }, { full_name: "O'Neil, Pat (buyer)" });
  await newLead(owner.workspace, { name: "Plain Store", city: "Zürich" });
  await signIn(page, owner);
  const results = async (q: string) => {
    await page.goto(`/leads?q=${encodeURIComponent(q)}`);
    await expect(page.getByRole("heading", { level: 1, name: "Leads" })).toBeVisible();
    await expect(page.getByRole("status")).toHaveCount(0);
    return page.getByRole("rowheader").getByRole("link").allTextContents();
  };
  for (const q of ["50% *off*", '(the "best")', "\\ shop_", "o'neil, pat (", strange]) expect(await results(q), q).toEqual([strange]);
  for (const q of [".*", "%%", "S_ore", "x),name.not.is.null", "Pl*in"]) expect(await results(q), q).toEqual([]);
  expect(await results("züri")).toEqual(["Plain Store"]);

  const { error } = await admin.from("companies").insert(
    Array.from({ length: 30 }, (_, index) => ({ workspace_id: owner.workspace, name: `Paged ${index}`, domain: `paged-${index}-${run}.example`, status: "lost" })),
  );
  expect(error).toBeNull();
  await page.goto("/leads?status=lost&q=paged");
  await expect(page.getByText("Page 1 of 2, 30 leads")).toBeVisible();
  const firstPage = await page.getByRole("rowheader").allTextContents();
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL("/leads?q=paged&status=lost&page=2");
  await expect(page.getByText("Page 2 of 2, 30 leads")).toBeVisible();
  const all = [...firstPage, ...(await page.getByRole("rowheader").allTextContents())];
  expect(new Set(all).size).toBe(30);
  await page.goto("/leads?status=lost&page=99");
  await expect(page.getByText("Page 1 of 2, 30 leads")).toBeVisible();
});

test("H: after a stop the lead shows Do not contact, and no message can be approved", async ({ page }) => {
  const lead = await newLead(owner.workspace, { name: "Bright Row Boutique" }, { full_name: "Sara Lind" });
  const silent = await add("contacts", { workspace_id: owner.workspace, company_id: lead.company, full_name: "Tom Noemail", source_url: "Trade fair" });
  const secondEmail = `second-${run}@brightrow.example`;
  const second = await add("contacts", { workspace_id: owner.workspace, company_id: lead.company, full_name: "Ann Second", email: secondEmail, source_url: "Trade fair" });
  const messages = [await newMessage(owner.workspace, lead.contact), await newMessage(owner.workspace, second), await newMessage(owner.workspace, silent)];
  expect((await approve(owner.client, messages[0])).data).toEqual([{ status: "approved" }]);

  await signIn(page, owner);
  await page.goto(`/leads/${lead.company}`);
  for (const name of ["Sara Lind", "Tom Noemail", "Ann Second"]) await expect(page.getByText(name, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Stop contacting this company" }).click();
  await expect(page.getByRole("button", { name: "No, go back" })).toBeFocused();
  await picture(page, "stop-question-1280");
  await page.getByRole("button", { name: "Yes, stop" }).click();
  await expect(page.getByRole("heading", { name: "Do not contact" })).toBeVisible();
  await expect(page.getByText("You stopped contacting this company")).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop contacting this company" })).toHaveCount(0);
  await picture(page, "stopped-1280");
  await page.goto("/leads?status=stopped");
  await expect(page.getByRole("row", { name: /Bright Row Boutique/ })).toContainText("Do not contact");

  const { data: after } = await admin.from("messages").select("status").in("id", messages);
  expect(after).toEqual([{ status: "cancelled" }, { status: "cancelled" }, { status: "cancelled" }]);
  const { data: blocked } = await admin.from("suppressions").select("email").eq("workspace_id", owner.workspace).in("email", [lead.email, secondEmail]);
  expect(blocked).toHaveLength(2);

  const refused = "do not contact: this company or address is stopped";
  await admin.from("companies").update({ status: "new" }).eq("id", lead.company);
  expect(await valueOf("select status from companies where id = $1", [lead.company])).toBe("stopped");
  for (const [index, contact] of [lead.contact, second, silent].entries()) {
    expect((await approve(owner.client, messages[index])).error?.message).toBe(refused);
    expect((await approve(admin, messages[index])).error?.message).toBe(refused);
    const fresh = await newMessage(owner.workspace, contact, 2);
    expect((await approve(owner.client, fresh)).error?.message).toBe(refused);
  }
  const straightIn = await owner.client.from("messages").insert({
    workspace_id: owner.workspace, contact_id: silent, step: 3, subject: "Hi", body: "Hi", status: "approved", approved_by: owner.id,
  });
  expect(straightIn.error?.message).toBe(refused);
  await expect(db.query("update messages set status = 'approved', approved_by = $2 where id = $1", [messages[0], owner.id])).rejects.toThrow(refused);
  expect((await admin.rpc("claim_next_message", { p_workspace: owner.workspace })).data).toEqual([]);

  const late = `late-${run}@brightrow.example`;
  expect((await owner.client.from("contacts").update({ email: late }).eq("id", silent)).error).toBeNull();
  expect(await valueOf("select count(*)::int from suppressions where workspace_id = $1 and email = $2", [owner.workspace, late])).toBe(1);
});

test("H: a stop and an approval at the same moment never leave an approved message", async () => {
  for (let round = 0; round < 8; round += 1) {
    const lead = await newLead(owner.workspace);
    const message = await newMessage(owner.workspace, lead.contact);
    const [stop] = await Promise.all([
      owner.client.rpc("stop_company", { p_workspace: owner.workspace, p_company: lead.company }),
      approve(owner.client, message),
    ]);
    expect(stop.error).toBeNull();
    expect(await valueOf("select status from messages where id = $1", [message])).toBe("cancelled");
  }
});

test("H: deleting a contact leaves only the blocked address", async ({ page }) => {
  const oldEmail = `quentina.old-${run}@zephyrine.example`;
  const email = `quentina-${run}@zephyrine.example`;
  const lead = await newLead(
    owner.workspace,
    { name: "Copper Finch", notes: "Quentina Zephyrine prefers calls on +1 (555) 013-7788.", fit_reason: "Run by Quentina", what_they_sell: "Hoodies drawn by Quentina" },
    { full_name: "Quentina Zephyrine", email: oldEmail, phone: "+1 555 0137788", social_url: "https://www.instagram.com/quentinaz", permission_note: "Quentina said yes" },
  );
  const colleague = await add("contacts", { workspace_id: owner.workspace, company_id: lead.company, full_name: "Omar Stays", email: `omar-${run}@finch.example`, source_url: "Trade fair" });
  const kept = await newMessage(owner.workspace, colleague);
  await newMessage(owner.workspace, lead.contact);
  await add("replies", { workspace_id: owner.workspace, contact_id: lead.contact, provider_id: randomUUID(), body: "Quentina Zephyrine here", label: "question" });
  await admin.from("jobs").insert({ workspace_id: owner.workspace, type: "write_draft", payload: { contact_id: lead.contact }, dedupe_key: randomUUID() });
  await admin.from("activity").insert([
    { workspace_id: owner.workspace, company_id: lead.company, action: "Quentina replied", detail: `Call +15550137788 or write to ${oldEmail.toUpperCase()}` },
    { workspace_id: owner.workspace, action: "File imported", detail: `Skipped ${oldEmail}` },
  ]);

  await signIn(page, owner);
  await page.goto(`/leads/${lead.company}/contacts/${lead.contact}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Phone").fill("+1 555 0146655");
  await page.getByLabel("Contact name").fill("Quentina Marlowe");
  await page.getByRole("button", { name: "Save contact" }).click();
  await expect(page.getByText("Quentina Marlowe. From +1 555 0137788 to +1 555 0146655")).toBeVisible();

  const sending = await add("messages", { workspace_id: owner.workspace, contact_id: lead.contact, kind: "reply", subject: "Hello", body: "An answer" });
  expect((await approve(owner.client, sending)).error).toBeNull();
  expect((await admin.rpc("claim_next_message", { p_workspace: owner.workspace })).data).toMatchObject([{ id: sending }]);
  const early = await owner.client.rpc("delete_contact", { p_workspace: owner.workspace, p_contact: lead.contact });
  expect(early.error?.message).toBe("message_is_being_sent");
  expect(await valueOf("select full_name from contacts where id = $1", [lead.contact])).toBe("Quentina Marlowe");
  expect(await valueOf("select count(*)::int from suppressions where email = $1", [email])).toBe(0);
  await admin.from("messages").update({ status: "sent" }).eq("id", sending);

  await page.reload();
  const panel = page.locator("section").filter({ has: page.getByRole("link", { name: "Edit Quentina Marlowe" }) });
  await panel.getByRole("button", { name: "Delete this contact" }).click();
  await panel.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByText("Contact deleted", { exact: true })).toBeVisible();
  await expect(page.getByText("Quentina")).toHaveCount(0);
  await expect(page.getByText("Omar Stays", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Do not contact" })).toHaveCount(0);
  await picture(page, "contact-deleted-1280");

  const { rows: tables } = await db.query("select tablename from pg_tables where schemaname = 'public'");
  expect(tables.length).toBeGreaterThan(12);
  const found: string[] = [];
  for (const { tablename } of tables) {
    const { rows } = await db.query(
      `select to_jsonb(t)::text as row from public.${tablename} t
       where to_jsonb(t)::text ~* 'quentina|zephyrine|marlowe' or to_jsonb(t)::text ~ $1
          or regexp_replace(to_jsonb(t)::text, '[^0-9]', '', 'g') ~ '5550137788|5550146655'`,
      [lead.contact],
    );
    found.push(...rows.map(({ row }) => `${tablename}: ${JSON.parse(row).email}, ${JSON.parse(row).reason}`));
  }
  expect(found).toEqual([`suppressions: ${email}, contact deleted`]);
  expect(await valueOf("select status from messages where id = $1", [kept])).toBe("draft");
});

test("H: permission follows the country", async ({ page }) => {
  const canada = await newLead(owner.workspace, { name: "Maple Yard", country: "CA" }, { full_name: "Emery Sample" });
  const germany = await newLead(owner.workspace, { name: "Blaue Laterne", country: "DE" }, { full_name: "Kim Sample", permission_ok: true, permission_note: "Said yes" });
  const nowhere = await newLead(owner.workspace, { name: "Unknown Harbour", country: null });
  await signIn(page, owner);

  await page.goto(`/leads/${canada.company}`);
  await expect(page.getByText("Not yet. Canada needs permission first")).toBeVisible();
  await page.getByRole("button", { name: "Add permission" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Save permission" }).click();
  await expect(page.getByText("Write how they gave permission.")).toBeVisible();
  await expect(page.getByRole("checkbox")).toBeChecked();
  await page.getByLabel("How did they give permission?").fill("Asked for our catalogue at the Toronto fair");
  await page.getByRole("button", { name: "Save permission" }).click();
  await expect(page.getByText("Yes, permission given")).toBeVisible();
  await expect(page.getByText("Permission given", { exact: true })).toBeVisible();
  expect(await valueOf("select permission_note from contacts where id = $1", [canada.contact])).toBe("Asked for our catalogue at the Toronto fair");
  await page.getByRole("button", { name: "Remove permission" }).click();
  await page.getByRole("button", { name: "Yes, remove it" }).click();
  await expect(page.getByText("Not yet. Canada needs permission first")).toBeVisible();

  await page.goto(`/leads/${germany.company}`);
  await expect(page.getByText("No. We do not email Germany")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add permission" })).toHaveCount(0);
  await page.goto(`/leads/${nowhere.company}`);
  await expect(page.getByText("Not yet. The country is missing")).toBeVisible();
});

test("F: a search result shows in Leads only after it is added", async ({ page }) => {
  const domain = `finding-${run}.example`;
  const finding = await newLead(owner.workspace, { name: "Found Company", domain, city: "Boise", is_finding: true }, { email: `hi@${domain}`, role: "Buyer" });
  await signIn(page, owner);
  await page.goto("/leads?q=found company");
  await expect(page.getByText("No leads match.")).toBeVisible();
  await page.goto("/leads/new");
  await page.getByLabel("Company", { exact: true }).fill("Found Company");
  await page.getByLabel("Website").fill(domain);
  await page.getByLabel("Contact name").fill("Lee Found");
  await page.getByLabel("Email").fill(`hi@${domain}`);
  await page.getByLabel("Where you found them").fill("Trade fair");
  await page.getByRole("button", { name: "Save lead" }).click();
  await expect(page).toHaveURL(`/leads/${finding.company}`);
  for (const text of ["Lee Found", "Buyer", "Boise"]) await expect(page.getByText(text, { exact: true })).toBeVisible();
  expect(await valueOf("select count(*)::int from contacts where company_id = $1", [finding.company])).toBe(1);
});

test("another workspace's lead is not reachable by address", async ({ page }) => {
  const theirs = await newLead(stranger.workspace, { name: "Secret Company" });
  await signIn(page, owner);
  for (const path of ["", "/edit", "/contacts/new", `/contacts/${theirs.contact}`]) {
    await page.goto(`/leads/${theirs.company}${path}`);
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    await expect(page.getByText("Secret Company")).toHaveCount(0);
  }
  await page.goto("/leads?q=secret");
  await expect(page.getByText("No leads match.")).toBeVisible();

  for (const workspace of [stranger.workspace, owner.workspace]) {
    const stop = await owner.client.rpc("stop_company", { p_workspace: workspace, p_company: theirs.company });
    const remove = await owner.client.rpc("delete_contact", { p_workspace: workspace, p_contact: theirs.contact });
    expect([stop.error?.message, remove.error?.message]).toEqual(["lead_not_found", "contact_not_found"]);
  }
  const lead = { name: "x", domain: `x-${run}.example`, source_url: "x" };
  expect((await owner.client.rpc("add_lead", { p_workspace: stranger.workspace, p_lead: lead })).error?.code).toBe("42501");
  expect(await valueOf("select status from companies where id = $1", [theirs.company])).toBe("new");
  expect(await valueOf("select email from contacts where id = $1", [theirs.contact])).toBe(theirs.email);
});

test("a user with no workspace sees the empty page", async ({ page }) => {
  await signIn(page, homeless);
  await page.goto("/leads");
  await expect(page.getByText("No leads yet.")).toBeVisible();
});

test("works at 390 px", async ({ page }) => {
  const lead = await newLead(owner.workspace, { name: "Paper Kite Apparel", city: "Denver" }, { full_name: "Joel Marsh", phone: "+1 555 0176" });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, owner);
  for (const [name, path, heading] of [
    ["leads", "/leads", "Leads"],
    ["add-lead", "/leads/new", "Add a lead"],
    ["one-lead", `/leads/${lead.company}`, "Paper Kite Apparel"],
    ["edit-company", `/leads/${lead.company}/edit`, "Edit company"],
    ["edit-contact", `/leads/${lead.company}/contacts/${lead.contact}`, "Edit contact"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await noSidewaysScroll(page);
    await picture(page, `${name}-390`);
  }
  await page.goto(`/leads/${lead.company}`);
  await page.getByRole("button", { name: "Stop contacting this company" }).click();
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Yes, stop" }).click();
  await expect(page.getByRole("heading", { name: "Do not contact" })).toBeVisible();
  await page.setViewportSize({ width: 1360, height: 940 });
  await page.goto("/leads");
  await expect(page.getByRole("heading", { level: 1, name: "Leads" })).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
  await noSidewaysScroll(page);
  await picture(page, "leads-1360");
});
