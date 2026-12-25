import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const options = { auth: { persistSession: false } };
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const owner = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, options);

const email = `products-${randomBytes(6).toString("hex")}@test.example`;
const password = randomBytes(18).toString("base64url");
const pdf = { name: "ce.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") };
let userId = "";
let workspace = "";
let otherWorkspace = "";
let otherProduct = "";
let photo: { name: string; mimeType: string; buffer: Buffer };

test.describe.configure({ mode: "serial" });

async function newWorkspace(name: string) {
  const { data, error } = await admin.from("workspaces").insert({ name, is_test: true }).select("id").single();
  expect(error).toBeNull();
  return data!.id as string;
}

test.beforeAll(async ({ browser }) => {
  expect(new URL(url).hostname).toBe("127.0.0.1");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
  workspace = await newWorkspace("Products test");
  otherWorkspace = await newWorkspace("Another products test");
  expect((await admin.from("members").insert({ workspace_id: workspace, user_id: userId })).error).toBeNull();
  const other = await admin
    .from("products")
    .insert({ workspace_id: otherWorkspace, name: "Secret jacket", category: "clothing" })
    .select("id")
    .single();
  expect(other.error).toBeNull();
  otherProduct = other.data!.id;
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();

  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  await page.setContent("<body style='margin:0;height:100vh;background:linear-gradient(120deg,#0b5d4b,#f2b134)'></body>");
  photo = { name: "hoodie.png", mimeType: "image/png", buffer: await page.screenshot() };
  await page.close();
});

test.afterAll(async () => {
  for (const bucket of ["product-photos", "certificates"]) {
    for (const product of (await admin.storage.from(bucket).list(workspace)).data ?? []) {
      const folder = `${workspace}/${product.name}`;
      const files = (await admin.storage.from(bucket).list(folder)).data ?? [];
      if (files.length) await admin.storage.from(bucket).remove(files.map((file) => `${folder}/${file.name}`));
    }
  }
  for (const id of [workspace, otherWorkspace]) if (id) await admin.from("workspaces").delete().eq("id", id);
  if (userId) await admin.auth.admin.deleteUser(userId);
});

test.beforeEach(async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
});

const card = (page: Page, name: string) => page.getByRole("article").filter({ has: page.getByRole("heading", { name, exact: true }) });
const level = (page: Page, number: number) => page.getByRole("group", { name: `Price level ${number}` });
const save = (page: Page) => page.getByRole("button", { name: "Save product" }).click();
const picture = (page: Page, info: TestInfo, name: string) =>
  page.screenshot({ path: join(process.env.PICTURE_FOLDER ?? info.outputDir, `products-${name}.png`), fullPage: true });
const record = async (name: string) =>
  (await admin.from("products").select("*, price_tiers!price_tiers_product_id_fkey(min_quantity, unit_price::text)").eq("workspace_id", workspace).eq("name", name).maybeSingle()).data;

async function expectPhotoLoaded(page: Page, name: string) {
  const image = page.getByRole("img", { name });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(800);
}

test("a hoodie with two price levels and a photo is the same after a reload", async ({ page }, info) => {
  await page.goto("/products");
  await expect(page.getByText("No products yet.")).toBeVisible();
  await picture(page, info, "empty");
  await page.getByRole("link", { name: "Add a product" }).click();

  await page.getByLabel("Product name").fill("Heavyweight hoodie");
  await page.getByLabel("Category").selectOption("Clothing");
  await page.getByRole("button", { name: "Add price, photos and more details" }).click();
  await page.getByLabel("Description").fill("400 gsm cotton fleece. Your label, print or embroidery.");
  await page.getByLabel("Fabric").fill("Cotton fleece, 400 gsm");
  await page.getByLabel("Sizes").fill("S, M, L, XL");
  await page.getByLabel("Sample price").fill("40");
  await page.getByLabel("Minimum order").fill("50");
  await page.getByLabel("Days to make").fill("25");
  await level(page, 1).getByLabel("Pieces, from").fill("50");
  await level(page, 1).getByLabel("Price each").fill("18.29");
  await page.getByRole("button", { name: "Add a price level" }).click();
  await level(page, 2).getByLabel("Pieces, from").fill("50");
  await level(page, 2).getByLabel("Price each").fill("15.1");
  await page.getByLabel("Add photos").setInputFiles(photo);
  await save(page);

  await expect(page.getByText("There is already a price for 50 pieces.")).toBeVisible();
  await expect(level(page, 2).getByLabel("Pieces, from")).toBeFocused();
  await expect(page.getByLabel("Product name")).toHaveValue("Heavyweight hoodie");
  await expect(page.getByLabel("Category")).toHaveValue("clothing");
  await picture(page, info, "form-error");
  await level(page, 2).getByLabel("Pieces, from").fill("200");
  await save(page);

  await expect(page).toHaveURL("/products");
  await page.reload();
  const hoodie = card(page, "Heavyweight hoodie");
  for (const text of ["50 pieces", "50+ USD 18.29", "200+ USD 15.10", "USD 40.00", "Not needed"]) {
    await expect(hoodie.getByText(text, { exact: true })).toBeVisible();
  }
  await expectPhotoLoaded(page, "Photo of Heavyweight hoodie");

  await hoodie.getByRole("link", { name: "Edit product" }).click();
  await expect(page.getByLabel("Product name")).toHaveValue("Heavyweight hoodie");
  await page.reload();
  await expect(page.getByLabel("Category")).toHaveValue("clothing");
  await expect(page.getByLabel("Fabric")).toHaveValue("Cotton fleece, 400 gsm");
  await expect(page.getByLabel("Sizes")).toHaveValue("S, M, L, XL");
  await expect(page.getByLabel("Sample price")).toHaveValue("40.00");
  await expect(page.getByLabel("Minimum order")).toHaveValue("50");
  await expect(page.getByLabel("Days to make")).toHaveValue("25");
  await expect(level(page, 1).getByLabel("Price each")).toHaveValue("18.29");
  await expect(level(page, 2).getByLabel("Pieces, from")).toHaveValue("200");
  await expect(level(page, 2).getByLabel("Price each")).toHaveValue("15.10");
  await expectPhotoLoaded(page, "Photo 1");
  await picture(page, info, "edit");

  const saved = await record("Heavyweight hoodie");
  expect(saved.photo_paths).toHaveLength(1);
  expect(saved.photo_paths[0]).toMatch(new RegExp(`^${workspace}/${saved.id}/[0-9a-f-]{36}\\.png$`));
  const open = await fetch(`${url}/storage/v1/object/public/product-photos/${saved.photo_paths[0]}`);
  expect(open.ok).toBe(false);
});

test("a product can be changed, and an old photo is removed", async ({ page }) => {
  const before = await record("Heavyweight hoodie");
  await page.goto(`/products/${before.id}`);
  await page.getByLabel("Minimum order").fill("");
  await level(page, 1).getByLabel("Price each").fill("17.05");
  await page.getByRole("button", { name: "Remove price level 2" }).click();
  await page.getByRole("button", { name: "Remove photo 1" }).click();
  await page.getByLabel("Add photos").setInputFiles([photo, { ...photo, name: "back.png" }]);
  await expect(page.getByRole("img", { name: "Photo 2" })).toBeVisible();
  await save(page);
  await expect(page).toHaveURL("/products");
  const hoodie = card(page, "Heavyweight hoodie");
  await expect(hoodie.getByText("50+ USD 17.05", { exact: true })).toBeVisible();
  await expect(hoodie.getByText("Not set", { exact: true })).toBeVisible();

  const after = await record("Heavyweight hoodie");
  expect(after.price_tiers).toEqual([{ min_quantity: 50, unit_price: "17.05" }]);
  expect(after.photo_paths).toHaveLength(2);
  const files = await admin.storage.from("product-photos").list(`${workspace}/${after.id}`);
  expect(files.data!.map((file) => `${workspace}/${after.id}/${file.name}`).sort()).toEqual([...after.photo_paths].sort());
});

test("a product can be hidden and shown again", async ({ page }) => {
  await page.goto("/products");
  await card(page, "Heavyweight hoodie").getByRole("link", { name: "Edit product" }).click();
  await page.getByRole("button", { name: "Hide product" }).click();
  await expect(page.getByText("This product is hidden")).toBeVisible();
  await page.goto("/products");
  await expect(page.getByText("All your products are hidden.")).toBeVisible();
  await expect(card(page, "Heavyweight hoodie")).toHaveCount(0);
  await page.getByRole("link", { name: "Hidden (1)" }).click();
  await card(page, "Heavyweight hoodie").getByRole("button", { name: "Show again" }).click();
  await expect(page.getByText("No hidden products.")).toBeVisible();
  await page.goto("/products");
  await expect(card(page, "Heavyweight hoodie")).toBeVisible();
});

test("a motorbike suit cannot be offered until its certificate is added", async ({ page }, info) => {
  await page.goto("/products/new");
  await page.getByLabel("Product name").fill("Motorbike suit");
  await page.getByLabel("Category").selectOption("Motorbike");
  await expect(page.getByText("Motorbike products always need a certificate.")).toBeVisible();
  await save(page);
  await expect(page).toHaveURL("/products");
  const suit = card(page, "Motorbike suit");
  await expect(suit.getByText("Cannot be offered yet. Add its certificate first.")).toBeVisible();
  expect(await record("Motorbike suit")).toMatchObject({ certificate_needed: true, certificate_path: null });
  await picture(page, info, "list");

  await suit.getByRole("link", { name: "Edit product" }).click();
  await expect(page.getByText("This product cannot be offered yet")).toBeVisible();
  await page.getByLabel("Add the certificate").setInputFiles({ ...pdf, buffer: Buffer.from("<!doctype html><p>no") });
  await expect(page.getByText("ce.pdf is not a certificate file we can use.")).toBeVisible();
  await page.getByLabel("Add the certificate").setInputFiles(pdf);
  await expect(page.getByText("ce.pdf", { exact: true })).toBeVisible();
  await save(page);
  await expect(page).toHaveURL("/products");
  await expect(suit.getByText("Added", { exact: true })).toBeVisible();
  await expect(suit.getByText("Cannot be offered yet.")).toHaveCount(0);

  const saved = await record("Motorbike suit");
  expect(saved.certificate_path).toMatch(new RegExp(`^${workspace}/${saved.id}/[0-9a-f-]{36}\\.pdf$`));
  const file = await page.request.get(`/products/${saved.id}/certificate`);
  expect(file.headers()["content-type"]).toBe("application/pdf");
  expect(await file.body()).toEqual(pdf.buffer);
});

test("a wrong file is refused in the form, and again on the server", async ({ page }) => {
  await page.goto("/products/new");
  await page.getByLabel("Product name").fill("False photo");
  await page.getByLabel("Category").selectOption("Uniform");
  await page.getByRole("button", { name: "Add price, photos and more details" }).click();
  await page.getByLabel("Add photos").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>") });
  await expect(page.getByText("x.png is not a photo we can use. Pick a JPG, PNG or WebP file.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Photo 1" })).toHaveCount(0);

  await page.getByLabel("Add photos").setInputFiles(photo);
  await page.route("**/storage/v1/object/upload/sign/**", (route) =>
    route.request().method() === "PUT" ? route.continue({ postData: "<!doctype html><script>alert(1)</script>" }) : route.continue(),
  );
  await save(page);
  await expect(page.getByText("A file is not a photo we can use.")).toBeVisible();
  await expect(page.getByLabel("Product name")).toHaveValue("False photo");
  expect(await record("False photo")).toBeNull();

  await page.unroute("**/storage/v1/object/upload/sign/**");
  await save(page);
  await expect(page).toHaveURL("/products");
  await expect(card(page, "False photo")).toBeVisible();
});

test("a lost connection keeps what was typed", async ({ page, context }) => {
  await page.goto("/products/new");
  await page.getByLabel("Product name").fill("Offline tee");
  await page.getByLabel("Category").selectOption("Clothing");
  await context.setOffline(true);
  await save(page);
  await expect(page.getByText("Your product was not saved. Check your internet")).toBeVisible();
  await expect(page.getByLabel("Product name")).toHaveValue("Offline tee");
  await context.setOffline(false);
  await save(page);
  await expect(page).toHaveURL("/products");
  await expect(card(page, "Offline tee")).toBeVisible();
});

test("another workspace's product cannot be opened or changed", async ({ page }) => {
  for (const id of [otherProduct, "not-an-id"]) {
    await page.goto(`/products/${id}`);
    await expect(page.getByText("There is no product at this address.")).toBeVisible();
    await expect(page.getByText("Secret jacket")).toHaveCount(0);
    expect((await page.request.get(`/products/${id}/certificate`)).status()).toBe(404);
  }
  await page.goto("/products");
  await expect(page.getByText("Secret jacket")).toHaveCount(0);

  const details = { name: "Taken", category: "clothing", description: "", sizes: [], currency: "USD", certificate_needed: false, photo_paths: [] };
  for (const p_workspace of [workspace, otherWorkspace]) {
    const { error } = await owner.rpc("save_product", { p_workspace, p_product: otherProduct, p_is_new: false, p_details: details, p_levels: [] });
    expect(error?.message).toBe("product_not_found");
  }
  const { data } = await admin.from("products").select("name").eq("id", otherProduct).single();
  expect(data!.name).toBe("Secret jacket");
});

test("a failed save changes nothing, and a made-up certificate is refused", async () => {
  const before = await record("Heavyweight hoodie");
  const call = (p_details: object, p_levels: object[]) =>
    owner.rpc("save_product", { p_workspace: workspace, p_product: before.id, p_is_new: false, p_details: { ...before, name: "Half saved", ...p_details }, p_levels });
  const twice = await call({}, [{ min_quantity: 10, unit_price: "1.00" }, { min_quantity: 10, unit_price: "2.00" }]);
  expect(twice.error?.code).toBe("23505");
  const madeUp = await call({ certificate_path: `${workspace}/${before.id}/none.pdf` }, []);
  expect(madeUp.error?.message).toBe("certificate_file_missing");
  const unsafe = await call({ category: "medical", certificate_needed: false }, []);
  expect(unsafe.error?.code).toBe("23514");
  expect(await record("Heavyweight hoodie")).toEqual(before);
});

test("the screens work at 390 px", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fits = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.goto("/products");
  await expectPhotoLoaded(page, "Photo of Heavyweight hoodie");
  await fits();
  await picture(page, info, "phone-list");
  await card(page, "Heavyweight hoodie").getByRole("link", { name: "Edit product" }).click();
  await page.getByRole("button", { name: "Add a price level" }).click();
  await level(page, 2).getByLabel("Pieces, from").fill("100");
  await level(page, 2).getByLabel("Price each").fill("16");
  await fits();
  await picture(page, info, "phone-edit");
  await save(page);
  await expect(page).toHaveURL("/products");
  await expect(card(page, "Heavyweight hoodie").getByText("100+ USD 16.00", { exact: true })).toBeVisible();
});
