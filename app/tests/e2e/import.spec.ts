import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const shots = "test-results/import-and-stop";

const run = randomBytes(6).toString("hex");
const users: string[] = [];
const workspaces: string[] = [];

type Person = { id: string; workspace: string; email: string; password: string };

async function newPerson(label: string): Promise<Person> {
  const email = `import-${label}-${run}@test.example`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  const id = data.user!.id;
  users.push(id);
  const workspace = await must(admin.from("workspaces").insert({ name: `Import test ${label}`, is_test: true }).select("id").single());
  workspaces.push(workspace.id);
  await must(admin.from("members").insert({ workspace_id: workspace.id, user_id: id }).select());
  return { id, workspace: workspace.id, email, password };
}

async function must<Data>(query: PromiseLike<{ data: Data; error: { message: string } | null }>): Promise<NonNullable<Data>> {
  const { data, error } = await query;
  expect(error).toBeNull();
  return data!;
}

type SavedCompany = {
  domain: string; name: string; status: string; country: string | null; notes: string | null;
  contacts: { full_name: string | null; email: string | null; source_url: string; permission_ok: boolean }[];
};
const companiesOf = async (workspace: string): Promise<Record<string, SavedCompany>> =>
  Object.fromEntries(
    (await must(admin.from("companies").select("domain, name, status, country, notes, contacts!contacts_same_ws(full_name, email, source_url, permission_ok)").eq("workspace_id", workspace).overrideTypes<SavedCompany[], { merge: false }>()))
      .map((company) => [company.domain, company]),
  );
const blockedIn = async (workspace: string) =>
  Object.fromEntries((await must(admin.from("suppressions").select("email, reason").eq("workspace_id", workspace))).map(({ email, reason }) => [email, reason]));

async function signIn(page: Page, { email, password }: Person) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
}

async function choose(page: Page, name: string, text: string) {
  await page.goto("/leads/import");
  await expect(page.getByLabel("CSV file")).toBeEnabled();
  await page.getByLabel("CSV file").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
}

const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

const twentyRows = [
  "Company,Website,Contact name,Email,Country",
  ...Array.from({ length: 16 }, (_, i) => `Shop ${i + 1},https://www.shop${i + 1}.example/,Person ${i + 1},person${i + 1}@shop${i + 1}.example,United States`),
  "Shop 1 again,shop1.example,Person 1,PERSON1@shop1.example,",
  "Shop 2 again,http://online.shop2.example/contact,,,",
  "Known shop,known.example,Kim Known,kim@known.example,",
  "Bad shop,bad.example,Bo Bad,bo@bad,",
].join("\r\n");

let owner: Person;
let other: Person;

test.beforeAll(async () => {
  expect(new URL(url).hostname).toBe("127.0.0.1");
  owner = await newPerson("owner");
  other = await newPerson("other");
});
test.afterAll(async () => {
  await admin.from("workspaces").delete().in("id", workspaces);
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

test("20 rows with 3 duplicates and 1 bad email: 16 saved, 4 explained, and nothing more the second time", async ({ page }) => {
  const known = await must(admin.from("companies").insert({ workspace_id: owner.workspace, name: "Known shop", domain: "known.example" }).select("id").single());
  await must(admin.from("contacts").insert({ workspace_id: owner.workspace, company_id: known.id, email: "kim@known.example", source_url: "https://known.example" }).select());

  await signIn(page, owner);
  await choose(page, "buyers.csv", twentyRows);
  await expect(page.getByText("16 rows will be saved.")).toBeVisible();
  const skipped = page.getByRole("list", { name: "Skipped rows" }).getByRole("listitem");
  await expect(skipped).toHaveCount(4);
  await expect(skipped.nth(0)).toContainText("Row 18. Duplicate: person1@shop1.example is also in row 2.");
  await expect(skipped.nth(1)).toContainText("Row 19. Duplicate: shop2.example is also in row 3");
  await expect(skipped.nth(2)).toContainText("Row 20. Duplicate: kim@known.example is already in your leads.");
  await expect(skipped.nth(3)).toContainText('Row 21. "bo@bad" is not a correct email address.');
  await page.screenshot({ path: `${shots}/import-preview-desktop.png`, fullPage: true });
  expect(Object.keys(await companiesOf(owner.workspace))).toEqual(["known.example"]);

  await page.getByRole("button", { name: "Save 16 rows" }).click();
  await expect(page.getByText("16 new companies and 16 new people.")).toBeVisible();
  await page.screenshot({ path: `${shots}/import-saved-desktop.png`, fullPage: true });
  const saved = await companiesOf(owner.workspace);
  expect(Object.keys(saved)).toHaveLength(17);
  expect(saved["shop3.example"]).toMatchObject({
    name: "Shop 3", status: "new", country: "US",
    contacts: [{ full_name: "Person 3", email: "person3@shop3.example", source_url: "Imported from a CSV file", permission_ok: false }],
  });

  await page.getByRole("button", { name: "Import another file" }).click();
  await page.getByLabel("CSV file").setInputFiles({ name: "buyers.csv", mimeType: "text/csv", buffer: Buffer.from(twentyRows) });
  await expect(page.getByText("Nothing new to save.")).toBeVisible();
  await expect(skipped).toHaveCount(20);
  await expect(page.getByRole("button", { name: /^Save/ })).toHaveCount(0);

  const again = await page.evaluate(async (text) => {
    const form = new FormData();
    form.set("file", new File([text], "buyers.csv"));
    return (await fetch("/leads/import/save", { method: "POST", body: form })).json();
  }, twentyRows);
  expect(again.saved).toEqual({ companies: 0, people: 0, blocked: 0, raised: 0, cancelled: 0 });
  expect(await companiesOf(owner.workspace)).toEqual(saved);
  expect(await companiesOf(other.workspace)).toEqual({});
});

test("an old-app export keeps every stop, and nobody it wrote to becomes new", async ({ page }) => {
  const person = await newPerson("old");
  const lead = async (domain: string) => {
    const company = await must(admin.from("companies").insert({ workspace_id: person.workspace, name: domain, domain, country: "US" }).select("id").single());
    const contact = await must(
      admin.from("contacts").insert({ workspace_id: person.workspace, company_id: company.id, email: `buyer@${domain}`, source_url: `https://${domain}` }).select("id").single(),
    );
    const message = await must(
      admin.from("messages")
        .insert({ workspace_id: person.workspace, contact_id: contact.id, subject: "Hello", body: "A first message", status: "approved", approved_by: person.id })
        .select("id").single(),
    );
    return message.id as string;
  };
  const alreadyWritten = await lead("saved.example");
  const untouched = await lead("untouched.example");

  const row = (name: string, email: string, website: string, status: string) =>
    `x,${name},${name} Shop,${email},+1 555 0100,United States,North America,${website},@${name.toLowerCase()},Boutique,LinkedIn,${status},Hot,Likes hoodies,1735689600000,1735689600000`;
  const file = [
    "id,name,company,email,phone,country,market,website,instagram,type,source,status,priority,notes,added,updated",
    row("Nora", "nora@fresh.example", "fresh.example", "New"),
    row("Sent", "sent@sent.example", "sent.example", "Email Sent"),
    row("Stop", "stop@stop.example", "stop.example", "Opt-Out"),
    row("Bounce", "gone@bounce.example", "bounce.example", "Bounced"),
    row("Closed", "closed@closed.example", "closed.example", "Closed"),
    row("Free", "free@gmail.com", "", "Replied"),
    row("Odd", "odd@odd.example", "odd.example", "Called twice"),
    row("Buyer", "buyer@saved.example", "saved.example", "Email Sent"),
    row("Hidden", "hidden@gmail.com", "", "Opt-Out"),
  ].join("\n");

  await signIn(page, person);
  await page.setViewportSize({ width: 390, height: 844 });
  await choose(page, "void-hub-contacts.csv", file);
  await expect(page.getByText("4 rows will be saved.")).toBeVisible();
  await expect(page.getByText("4 rows need your answer first.")).toBeVisible();
  await noSideScroll(page);
  await page.screenshot({ path: `${shots}/import-questions-phone.png`, fullPage: true });

  await page.getByText(/columns are matched/).click();
  await page.getByLabel("Status", { exact: true }).selectOption("");
  await page.getByRole("button", { name: "Update the preview" }).click();
  await expect(page.getByText("This file comes from the old app.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Save/ })).toHaveCount(0);
  await noSideScroll(page);
  await page.getByLabel("Status", { exact: true }).selectOption({ label: "status (such as New)" });
  await page.getByRole("button", { name: "Update the preview" }).click();

  await page.getByLabel("Row 6: status of Closed Shop").selectOption("Won");
  await page.getByLabel("Row 7: website of Free Shop").fill("https://www.free-shop.example/about");
  await page.getByLabel("Row 8: status of Odd Shop").selectOption("Contacted");
  await page.getByRole("button", { name: "Update the preview" }).click();
  await expect(page.getByText("7 rows will be saved.")).toBeVisible();
  await page.getByRole("button", { name: "Save 7 rows" }).click();
  await expect(page.getByText("7 new companies and 7 new people.")).toBeVisible();
  await expect(page.getByText("1 row was left out without your answer.")).toBeVisible();
  await noSideScroll(page);
  await page.screenshot({ path: `${shots}/import-saved-phone.png`, fullPage: true });

  const saved = await companiesOf(person.workspace);
  expect(Object.fromEntries(Object.entries(saved).map(([domain, { status }]) => [domain, status]))).toEqual({
    "fresh.example": "new",
    "sent.example": "contacted",
    "stop.example": "stopped",
    "bounce.example": "contacted",
    "closed.example": "won",
    "free-shop.example": "replied",
    "odd.example": "contacted",
    "saved.example": "contacted",
    "untouched.example": "new",
  });
  expect(saved["fresh.example"].contacts[0].source_url).toBe("Imported from the old app");
  expect(await blockedIn(person.workspace)).toEqual({
    "stop@stop.example": "asked to stop",
    "gone@bounce.example": "bounced",
    "hidden@gmail.com": "asked to stop",
  });
  const messages = await must(admin.from("messages").select("id, status").eq("workspace_id", person.workspace));
  expect(Object.fromEntries(messages.map(({ id, status }) => [id, status]))).toEqual({ [alreadyWritten]: "cancelled", [untouched]: "approved" });

  await choose(page, "void-hub-contacts.csv", file);
  await expect(page.getByText("Nothing new to save.")).toBeVisible();
  await page.screenshot({ path: `${shots}/import-again-phone.png`, fullPage: true });
  expect(await companiesOf(person.workspace)).toEqual(saved);
});

test("a search result in the file becomes a lead, and the export leaves other search results out", async ({ page }) => {
  const person = await newPerson("finding");
  const finding = async (domain: string) => {
    const { id } = await must(admin.from("companies").insert({ workspace_id: person.workspace, name: "Found", domain, city: "Austin", is_finding: true }).select("id").single());
    await must(admin.from("contacts").insert({ workspace_id: person.workspace, company_id: id, email: `info@${domain}`, source_url: `https://${domain}` }).select());
  };
  for (const domain of ["match.example", "written.example", "quiet.example", "elsewhere.example"]) await finding(domain);

  await signIn(page, person);
  await choose(page, "found.csv", [
    "Company,Website,Name,Email,Status",
    "Match Shop,match.example,Mo Match,info@match.example,New",
    "Written Shop,written.example,Wim Written,,Email Sent",
    "Other Shop,other.example,Olga Other,info@elsewhere.example,Email Sent",
  ].join("\n"));
  await page.getByRole("button", { name: "Save 3 rows" }).click();
  await expect(page.getByText("3 new companies", { exact: false })).toBeVisible();

  const rows = await must(admin.from("companies").select("domain, name, city, status, is_finding").eq("workspace_id", person.workspace));
  expect(Object.fromEntries(rows.map(({ domain, ...rest }) => [domain, rest]))).toEqual({
    "match.example": { name: "Match Shop", city: "Austin", status: "new", is_finding: false },
    "written.example": { name: "Written Shop", city: "Austin", status: "contacted", is_finding: false },
    "other.example": { name: "Other Shop", city: null, status: "contacted", is_finding: false },
    "elsewhere.example": { name: "Found", city: "Austin", status: "contacted", is_finding: false },
    "quiet.example": { name: "Found", city: "Austin", status: "new", is_finding: true },
  });
  const saved = await companiesOf(person.workspace);
  expect(saved["match.example"].contacts).toMatchObject([{ full_name: "Mo Match", email: "info@match.example" }]);
  expect(saved["written.example"].contacts.map(({ full_name }) => full_name).sort()).toEqual(["Wim Written", null]);

  const text = await (await page.request.get("/leads/import/export")).text();
  expect(text).toContain("match.example");
  expect(text).not.toContain("quiet.example");
});

test("more than 1000 saved leads are all compared and all exported", async ({ page }) => {
  const person = await newPerson("many");
  const ids = await must(
    admin.from("companies").insert(Array.from({ length: 1000 }, (_, i) => ({ workspace_id: person.workspace, name: `Many ${i}`, domain: `many${i}.example` }))).select("id, domain"),
  );
  ids.push(...(await must(
    admin.from("companies").insert(Array.from({ length: 300 }, (_, i) => ({ workspace_id: person.workspace, name: `More ${i}`, domain: `more${i}.example` }))).select("id, domain"),
  )));
  await must(admin.from("contacts").insert(ids.map(({ id, domain }) => ({ workspace_id: person.workspace, company_id: id, email: `a@${domain}`, source_url: "https://source.example" }))).select("id").limit(1));

  await signIn(page, person);
  const rows = ids.map(({ domain }) => `${domain},a@${domain}`);
  await choose(page, "many.csv", ["Website,Email", ...rows, "extra.example,a@extra.example"].join("\n"));
  await expect(page.getByText("1 row will be saved.")).toBeVisible();
  await expect(page.getByText("1300 rows will be skipped.")).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export all leads" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^leads-\d{4}-\d{2}-\d{2}\.csv$/);
  expect((await readFile(await download.path(), "utf8")).trim().split("\r\n")).toHaveLength(1301);
});

test("a file close to 5 MB is read completely, and a bigger one is refused", async ({ page }) => {
  await signIn(page, other);
  const row = (i: number) => `big${i}.example,a@big${i}.example,${"n".repeat(4600)}`;
  await choose(page, "big.csv", ["Website,Email,Notes", ...Array.from({ length: 1040 }, (_, i) => row(i))].join("\n"));
  await expect(page.getByText("1040 rows will be saved.")).toBeVisible();
  await page.getByRole("button", { name: "Save 1040 rows" }).click();
  await expect(page.getByText("1040 new companies and 1040 new people.")).toBeVisible();

  await choose(page, "bigger.csv", `Website,Notes\nnorth.example,${"n".repeat(5 * 1024 * 1024)}`);
  await expect(page.getByText("This file is too big. The limit is 5 MB.")).toBeVisible();
  await choose(page, "sheet.csv", "PK\u0003\u0004 not a CSV");
  await expect(page.getByText("This is an Excel file.")).toBeVisible();
});

test("the export is private, guards formulas and holds only this workspace", async ({ page, request }) => {
  const person = await newPerson("export");
  const company = await must(
    admin.from("companies").insert({ workspace_id: person.workspace, name: "=1+1", domain: "formula.example", notes: "@SUM(A1)" }).select("id").single(),
  );
  await must(admin.from("contacts").insert({ workspace_id: person.workspace, company_id: company.id, full_name: "-Dash", phone: "+1 555 0100", source_url: "https://formula.example" }).select());

  const signedOut = await request.get("/leads/import/export", { maxRedirects: 0 });
  expect(signedOut.status()).toBe(307);
  expect(signedOut.headers().location).toContain("/sign-in");

  await signIn(page, person);
  const response = await page.request.get("/leads/import/export");
  expect(response.headers()["cache-control"]).toContain("private");
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(response.headers()["content-disposition"]).toContain("attachment");
  const text = await response.text();
  for (const cell of [`"'=1+1"`, `"'-Dash"`, `"'+1 555 0100"`, `"'@SUM(A1)"`]) expect(text).toContain(cell);
  expect(text.trim().split("\r\n")).toHaveLength(2);
});

test("a request from another site or with made-up choices saves nothing", async ({ page }) => {
  const person = await newPerson("tamper");
  await signIn(page, person);
  const file = { name: "a.csv", mimeType: "text/csv", buffer: Buffer.from("Website,Email\nnorth.example,a@north.example") };
  const crossSite = await page.request.post("/leads/import/save", { multipart: { file }, headers: { "Sec-Fetch-Site": "cross-site" } });
  expect(crossSite.status()).toBe(403);
  const madeUp: Record<string, string>[] = [{ match: '{"website":9}' }, { match: '{"workspace_id":0}' }, { match: "{" }, { answers: '{"2":{"status":"approved"}}' }];
  for (const extra of madeUp) {
    const response = await page.request.post("/leads/import/save", { multipart: { file, ...extra } });
    expect(await response.json()).toMatchObject({ ok: false });
  }
  expect(await companiesOf(person.workspace)).toEqual({});
});

test("the database refuses an import into someone else's workspace", async () => {
  const [person, victim] = [await newPerson("intruder"), await newPerson("victim")];
  const visitor = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const company = { name: "North", domain: "north.example", status: "new" };
  const save = (workspace: string, blocks: object[], companies: object[]) =>
    visitor.rpc("import_leads", { p_workspace: workspace, p_blocks: blocks, p_companies: companies, p_contacts: [], p_raises: [] });
  expect((await save(victim.workspace, [], [company])).error).not.toBeNull();

  const { error } = await visitor.auth.signInWithPassword({ email: person.email, password: person.password });
  expect(error).toBeNull();
  expect((await save(victim.workspace, [], [company])).error?.code).toBe("42501");
  expect((await save(victim.workspace, [{ email: "a@north.example", reason: "x" }], [])).error?.code).toBe("42501");
  expect((await save(person.workspace, [{ email: "a@north.example", reason: "x" }], [{ ...company, status: "wrong" }])).error).not.toBeNull();
  expect(await blockedIn(person.workspace)).toEqual({});
  expect((await save(person.workspace, [], [company])).data).toMatchObject({ companies: 1 });
  expect(await companiesOf(victim.workspace)).toEqual({});
  expect(await blockedIn(victim.workspace)).toEqual({});
});
