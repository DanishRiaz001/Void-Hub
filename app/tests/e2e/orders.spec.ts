import { randomBytes, randomUUID } from "node:crypto";
import { inflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const local = () => expect(new URL(url).hostname).toBe("127.0.0.1");
let admin: SupabaseClient;

type Desk = { email: string; password: string; userId: string; workspace: string; lead: string; hoodie: string; suit: string };
const desks: Desk[] = [];
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

async function add(table: string, row: object): Promise<string> {
  const { data, error } = await admin.from(table).insert(row).select("id").single();
  expect(error, table).toBeNull();
  return data!.id;
}

async function newDesk(): Promise<Desk> {
  const email = `orders-${randomBytes(6).toString("hex")}@test.example`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  const userId = data.user!.id;
  const workspace = await add("workspaces", {
    name: "VOID Test Desk", is_test: true, sender_name: "Test Sender", postal_address: "1 Sample Street\nTestville",
  });
  const desk: Desk = { email, password, userId, workspace, lead: "", hoodie: "", suit: "" };
  desks.push(desk);
  expect((await admin.from("members").insert({ workspace_id: workspace, user_id: userId })).error).toBeNull();
  desk.lead = await add("companies", { workspace_id: workspace, name: "Made-up Supply", domain: `${randomUUID()}.example`, country: "US" });
  desk.hoodie = await add("products", { workspace_id: workspace, name: "Test hoodie", category: "clothing", minimum_order: 50, lead_time_days: 25 });
  desk.suit = await add("products", { workspace_id: workspace, name: "Test suit", category: "motorbike", certificate_needed: true });
  const { error: prices } = await admin.from("price_tiers").insert([
    { product_id: desk.hoodie, min_quantity: 50, unit_price: 21.5 },
    { product_id: desk.hoodie, min_quantity: 100, unit_price: 18.35 },
    { product_id: desk.hoodie, min_quantity: 300, unit_price: 15 },
  ]);
  expect(prices).toBeNull();
  return desk;
}

async function signIn(page: Page, desk: Desk) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(desk.email);
  await page.getByLabel("Password").fill(desk.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
}

async function asOwner(desk: Desk) {
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, options);
  expect((await client.auth.signInWithPassword({ email: desk.email, password: desk.password })).error).toBeNull();
  return client;
}

function pdfText(pdf: Buffer): string {
  const raw = pdf.toString("latin1");
  const pages = [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].flatMap(([, body]) => {
    try {
      return [inflateSync(Buffer.from(body, "latin1")).toString("latin1")];
    } catch {
      return [];
    }
  });
  return pages
    .flatMap((page) => [...page.matchAll(/\[([^\]]*)\] TJ/g)])
    .map(([, parts]) => [...parts.matchAll(/<([0-9a-f]+)>/gi)].map(([, hex]) => Buffer.from(hex, "hex").toString("latin1")).join(""))
    .join("\n");
}

const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

const row = async (id: string) => (await admin.from("orders").select("*").eq("id", id).single()).data!;
const leadStatus = async (desk: Desk) => (await admin.from("companies").select("status").eq("id", desk.lead).single()).data!.status;

async function makeQuote(page: Page, desk: Desk, quantity: string) {
  await page.goto(`/orders/new?company=${desk.lead}`);
  await expect(page.getByLabel("Lead")).toHaveValue(desk.lead);
  await page.getByLabel("Product").selectOption(desk.hoodie);
  await page.getByLabel("Quantity").fill(quantity);
  await expect(page.getByText("Suggested price")).toBeVisible();
  await page.getByRole("button", { name: "Make quote" }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop()!;
}

async function fillAndConfirm(page: Page) {
  await page.getByLabel("Delivery date").fill(inDays(60));
  await page.getByLabel("Payment terms").fill("Half before making, half before shipping.");
  await page.getByLabel("Valid until").fill(inDays(14));
  await page.getByRole("button", { name: "Confirm quote" }).click();
  await expect(page.getByRole("link", { name: "Open the PDF" })).toBeVisible();
}

test.beforeAll(() => {
  local();
  admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
});
test.afterAll(async () => {
  local();
  for (const { workspace, userId } of desks) {
    const { data: orders } = await admin.from("orders").select("quality_photo_paths").eq("workspace_id", workspace);
    const paths = orders?.flatMap((order) => order.quality_photo_paths) ?? [];
    if (paths.length) await admin.storage.from("quality-photos").remove(paths);
    await admin.from("orders").delete().eq("workspace_id", workspace);
    expect((await admin.from("workspaces").delete().eq("id", workspace)).error).toBeNull();
    await admin.auth.admin.deleteUser(userId);
  }
});

test("a quote picks the right price level, and its PDF waits for confirmation", async ({ page }, info) => {
  const desk = await newDesk();
  await signIn(page, desk);
  await page.goto("/orders");
  await expect(page.getByText("No orders yet.")).toBeVisible();
  await add("companies", { workspace_id: desk.workspace, name: "Unsaved Result", domain: `${randomUUID()}.example`, is_finding: true });
  await page.goto(`/orders/new?company=${desk.lead}`);
  await expect(page.locator("option", { hasText: "Made-up Supply" })).toHaveCount(1);
  await expect(page.locator("option", { hasText: "Unsaved Result" })).toHaveCount(0);
  await expect(page.locator("option", { hasText: "Test suit (needs a certificate)" })).toBeDisabled();
  await page.getByLabel("Product").selectOption(desk.hoodie);
  await page.getByLabel("Quantity").fill("20");
  await expect(page.getByText("No price for this quantity. The smallest priced quantity is 50 pieces.")).toBeVisible();

  const id = await makeQuote(page, desk, "150");
  await expect(page.getByLabel("Price for one piece (USD)")).toHaveValue("18.35");
  await expect(page.getByText("Total for 150: USD 2,752.50")).toBeVisible();
  await page.screenshot({ path: info.outputPath("confirm.png"), fullPage: true });
  const pdfUrl = `/orders/${id}/quote.pdf`;
  await expect(page.getByRole("link", { name: "Open the PDF" })).toHaveCount(0);
  const early = await page.request.get(pdfUrl);
  expect(early.status()).toBe(409);
  expect(await early.text()).toContain("Confirm the quote first.");
  expect((await row(id)).unit_price).toBeNull();

  await page.getByLabel("Delivery date").fill(inDays(60));
  await page.getByRole("button", { name: "Confirm quote" }).click();
  await expect(page.getByText("Enter the payment terms.")).toBeVisible();
  expect((await page.request.get(pdfUrl)).status()).toBe(409);

  await page.getByText("Change this quote").click();
  await page.getByRole("button", { name: "Change quote" }).click();
  await fillAndConfirm(page);
  const response = await page.request.get(pdfUrl);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  const { writeFile } = await import("node:fs/promises");
  const pdf = await response.body();
  await writeFile(info.outputPath("quote.pdf"), pdf);
  const text = pdfText(pdf);
  const each = /USD ([\d,.]+)/.exec(text.split("Price each")[1])![1];
  const total = /USD ([\d,.]+)/.exec(text.split("Total")[1])![1].replace(",", "");
  const quantity = /(\d+) pieces/.exec(text)![1];
  expect(quantity).toBe("150");
  expect(each).toBe("18.35");
  expect(Math.round(Number(total) * 100)).toBe(Number(quantity) * Math.round(Number(each) * 100));
  for (const part of ["Test hoodie", "Made-up Supply", "Test Sender", "1 Sample Street", "Half before making, half before shipping.", "Valid until", "Delivery date"]) {
    expect(text).toContain(part);
  }

  await page.getByText("Change this quote").click();
  await page.locator("details").getByLabel("Quantity").fill("300");
  await page.getByRole("button", { name: "Change quote" }).click();
  await expect(page.getByLabel("Price for one piece (USD)")).toHaveValue("15.00");
  expect((await page.request.get(pdfUrl)).status()).toBe(409);

  const owner = await asOwner(desk);
  const certificate = await owner.from("orders").insert({ workspace_id: desk.workspace, company_id: desk.lead, product_id: desk.suit, quantity: 10 });
  expect(certificate.error?.message).toBe("This product needs a certificate first. Upload it in Products.");
});

test("an order goes from quote to shipped, and no check can be skipped", async ({ page }, info) => {
  const desk = await newDesk();
  const owner = await asOwner(desk);
  await signIn(page, desk);
  const id = await makeQuote(page, desk, "150");
  await fillAndConfirm(page);
  const update = (change: object) => owner.from("orders").update(change).eq("id", id).select();

  await page.getByRole("button", { name: "Start sample" }).click();
  await page.getByLabel("Courier").fill("Test Courier");
  await page.getByRole("button", { name: "Sample sent" }).click();
  await expect(page.getByText("Sent with Test Courier.")).toBeVisible();
  expect(await leadStatus(desk)).toBe("sample");
  expect((await update({ stage: "making" })).error?.message).toBe("An order moves one step at a time.");
  await page.getByRole("button", { name: "The buyer accepted the sample" }).click();
  await expect(page.getByText("Deposit, step 3 of 5")).toBeVisible();

  await page.getByRole("button", { name: "Start making" }).click();
  await expect(page.getByText("Making cannot start yet. Mark the deposit as received first.")).toBeVisible();
  await page.screenshot({ path: info.outputPath("deposit-refused.png"), fullPage: true });
  const skipped = await update({ stage: "making" });
  expect(skipped.error?.code).toBe("23514");
  expect(skipped.error?.message).toContain("making_needs_deposit");
  expect((await row(id)).stage).toBe("deposit");

  await page.getByLabel("The deposit is in my account").check();
  await page.getByRole("button", { name: "Mark deposit as received" }).click();
  await expect(page.getByText("You, to start making")).toBeVisible();
  expect(await leadStatus(desk)).toBe("won");
  expect((await update({ quantity: 200 })).error?.message).toBe("The deposit is in, so this quote can no longer change.");
  await page.getByRole("button", { name: "Start making" }).click();
  await expect(page.getByText("Making, step 4 of 5")).toBeVisible();

  await page.getByLabel("Courier").fill("Test Courier");
  await page.getByLabel("Tracking number").fill("TEST-123");
  await page.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(page.getByText("This order cannot ship yet.")).toBeVisible();
  expect((await update({ stage: "shipped", courier: "x", tracking_number: "y" })).error?.message).toContain("shipping_needs_checks");
  expect((await update({ quality_approved_at: "2020-01-01" })).error?.message).toBe("Add at least one quality photo first.");

  const photo = (name: string) => ({ name, mimeType: "image/png", buffer: png });
  await page.getByLabel("Add photos").setInputFiles([photo("front.png"), photo("back.png")]);
  await expect(page.getByRole("img", { name: "Quality photo 2" })).toBeVisible();
  await page.getByRole("button", { name: "Approve photos" }).click();
  await expect(page.getByText("Approved. If you add or remove a photo")).toBeVisible();
  await page.getByRole("button", { name: "Remove photo 2" }).click();
  await expect(page.getByRole("button", { name: "Approve photos" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Quality photo 2" })).toHaveCount(0);
  await page.getByRole("button", { name: "Approve photos" }).click();
  await expect(page.getByText("Approved. If you add or remove a photo")).toBeVisible();
  await page.getByLabel("The balance is in my account").check();
  await page.getByRole("button", { name: "Mark balance as received" }).click();
  await expect(page.getByText("You, to ship the goods")).toBeVisible();
  await expect(page.getByText("This order cannot ship yet.")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("making.png"), fullPage: true });

  await page.getByLabel("Courier").fill("Test Courier");
  await page.getByLabel("Tracking number").fill("TEST-123");
  await page.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(page.getByText("Shipped, step 5 of 5")).toBeVisible();
  const shipped = await row(id);
  expect(shipped).toMatchObject({ stage: "shipped", courier: "Test Courier", tracking_number: "TEST-123" });
  for (const step of ["quote_approved_at", "sample_sent_at", "deposit_received_at", "quality_approved_at", "balance_received_at"]) {
    expect(Math.abs(Date.now() - Date.parse(shipped[step])), step).toBeLessThan(120_000);
  }
  await page.getByRole("button", { name: "The buyer has the goods" }).click();
  await expect(page.getByText("This order is finished.")).toBeVisible();

  const { data: history } = await admin.from("activity").select("action").eq("workspace_id", desk.workspace).order("id");
  expect(history!.map(({ action }) => action)).toEqual([
    "Quote made", "Quote confirmed", "Sample started", "Sample sent", "Sample accepted by the buyer", "Deposit received",
    "Making started", "Quality photos added", "Quality photos approved", "Quality photo removed", "Quality photos approved",
    "Balance received", "Order shipped", "Order delivered",
  ]);
});

test("two people pressing at once change the order once, and a stopped lead stays stopped", async ({ page, context }) => {
  const desk = await newDesk();
  await signIn(page, desk);
  const id = await makeQuote(page, desk, "100");
  await fillAndConfirm(page);
  await page.getByLabel("The buyer does not need a sample").check();
  await page.getByRole("button", { name: "Skip sample" }).click();
  await expect(page.getByText("Deposit, step 3 of 5")).toBeVisible();
  await admin.from("companies").update({ status: "stopped" }).eq("id", desk.lead);

  const second = await context.newPage();
  await second.goto(`/orders/${id}`);
  const people = [page, second];
  for (const person of people) await person.getByLabel("The deposit is in my account").check();
  await Promise.all(people.map((person) => person.getByRole("button", { name: "Mark deposit as received" }).click()));
  for (const person of people) await expect(person.getByText("You, to start making")).toBeVisible();
  const { data } = await admin.from("activity").select("id").eq("workspace_id", desk.workspace).eq("action", "Deposit received");
  expect(data).toHaveLength(1);
  expect(await leadStatus(desk)).toBe("stopped");
  await page.goto(`/orders/new?company=${desk.lead}`);
  await expect(page.getByText("asked for no contact")).toBeVisible();
});

test("another workspace's order, PDF and photos cannot be reached", async ({ page, browser }) => {
  const [mine, theirs] = [await newDesk(), await newDesk()];
  await signIn(page, theirs);
  const id = await makeQuote(page, theirs, "150");
  await fillAndConfirm(page);
  expect((await page.request.get(`/orders/${id}/quote.pdf`)).status()).toBe(200);
  const path = `${theirs.workspace}/${id}/${randomUUID()}.png`;
  expect((await admin.storage.from("quality-photos").upload(path, png, { contentType: "image/png" })).error).toBeNull();

  const visitor = await browser.newContext();
  const outside = await visitor.newPage();
  const signedOut = await outside.request.get(`/orders/${id}/quote.pdf`, { maxRedirects: 0 });
  expect(signedOut.status()).toBe(307);
  await signIn(outside, mine);
  expect((await outside.request.get(`/orders/${id}/quote.pdf`)).status()).toBe(404);
  await outside.goto(`/orders/${id}`);
  await expect(outside.getByText("Made-up Supply")).toHaveCount(0);
  await expect(outside.getByRole("heading", { name: "Next step" })).toHaveCount(0);
  await outside.goto(`/orders/new?company=${theirs.lead}`);
  await expect(outside.getByLabel("Lead")).toHaveValue("");
  await visitor.close();

  const owner = await asOwner(mine);
  expect((await owner.from("orders").select("id").eq("id", id)).data).toEqual([]);
  expect((await owner.from("orders").update({ quantity: 1 }).eq("id", id).select()).data).toEqual([]);
  expect((await owner.from("orders").insert({ workspace_id: mine.workspace, company_id: theirs.lead, quantity: 1 })).error).not.toBeNull();
  expect((await owner.storage.from("quality-photos").download(path)).error).not.toBeNull();
  expect((await owner.storage.from("quality-photos").upload(`${theirs.workspace}/${id}/x.png`, png, { contentType: "image/png" })).error).not.toBeNull();
  await admin.storage.from("quality-photos").remove([path]);
});

test("the list and one order fit a phone and a wide screen", async ({ page }, info) => {
  const desk = await newDesk();
  const base = { workspace_id: desk.workspace, company_id: desk.lead, product_id: desk.hoodie };
  const at = new Date().toISOString();
  const quoted = { unit_price: 18.35, delivery_date: inDays(40), quote_approved_at: at };
  const first = await add("orders", { ...base, quantity: 150 });
  await add("orders", { ...base, quantity: 1, ...quoted, stage: "sample", sample_courier: "Test Courier", sample_sent_at: at, sample_due_date: inDays(9) });
  await add("orders", { ...base, quantity: 200, ...quoted, stage: "deposit" });
  await add("orders", { ...base, quantity: 300, ...quoted, stage: "making", deposit_received_at: at });
  await signIn(page, desk);
  for (const [width, height] of [[390, 844], [768, 1024], [1360, 900]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/orders");
    await expect(page.getByText("Safety checks on every order")).toBeVisible();
    await expect(page.getByRole("link", { name: /^Confirm quote/ })).toBeVisible();
    await noSideScroll(page);
    await page.screenshot({ path: info.outputPath(`list-${width}.png`), fullPage: true });
    await page.goto(`/orders/${first}`);
    await expect(page.getByRole("button", { name: "Confirm quote" })).toBeVisible();
    await noSideScroll(page);
    await page.screenshot({ path: info.outputPath(`order-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/orders/new");
  await noSideScroll(page);
  await fillPhoneQuote(page, first);
});

async function fillPhoneQuote(page: Page, id: string) {
  await page.goto(`/orders/${id}`);
  await fillAndConfirm(page);
  await page.getByRole("button", { name: "Start sample" }).click();
  await expect(page.getByText("Sample, step 2 of 5")).toBeVisible();
}
