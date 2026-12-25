import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const options = { auth: { persistSession: false } };
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const visitor = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, options);

const email = `sign-in-${randomBytes(6).toString("hex")}@test.example`;
const password = randomBytes(18).toString("base64url");
let userId = "";

test.beforeAll(async () => {
  expect(new URL(url).hostname).toBe("127.0.0.1");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
});
test.afterAll(async () => {
  await admin.auth.admin.deleteUser(userId);
});

async function signIn(page: Page, withPassword: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(withPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("a wrong password is refused", async ({ page }) => {
  await signIn(page, "not-the-password");
  await expect(page.getByText("The email or password is wrong.")).toBeVisible();
  await page.goto("/leads");
  await expect(page).toHaveURL("/sign-in");
});

test("a right password works, and signing out closes the session", async ({ page, context }) => {
  await signIn(page, password);
  await expect(page).toHaveURL("/");
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();

  await page.goto("/leads");
  await expect(page).toHaveURL("/leads");
  await expect(page.getByText("No leads yet.")).toBeVisible();

  const session = (await context.cookies()).filter((cookie) => cookie.name.startsWith("sb-"));
  expect(session.length).toBeGreaterThan(0);
  expect(session.every((cookie) => cookie.httpOnly)).toBe(true);

  await page.goto("/");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  await page.goto("/leads");
  await expect(page).toHaveURL("/sign-in");
});

for (const path of ["/", "/leads", "/leads/123", "/orders", "/a-page-that-does-not-exist", "/leads.png"]) {
  test(`opening ${path} when signed out goes to sign-in`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL("/sign-in");
  });
}

test("a session cookie with a changed user is refused", async ({ page, context, baseURL }) => {
  await signIn(page, password);
  await expect(page).toHaveURL("/");
  const cookies = (await context.cookies())
    .filter((cookie) => /^sb-.*-auth-token(\.\d+)?$/.test(cookie.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const name = cookies[0].name.replace(/\.\d+$/, "");
  const value = cookies.map((cookie) => cookie.value).join("").replace(/^base64-/, "");
  const session = JSON.parse(Buffer.from(value, "base64url").toString());
  const put = async (accessToken: string) => {
    const text = `base64-${Buffer.from(JSON.stringify({ ...session, access_token: accessToken })).toString("base64url")}`;
    await context.clearCookies();
    await context.addCookies(
      (text.match(/.{1,3000}/g) ?? []).map((part, index) => ({
        name: `${name}.${index}`,
        value: part,
        url: baseURL,
      })),
    );
  };

  await put(session.access_token);
  await page.goto("/leads");
  await expect(page).toHaveURL("/leads");

  const [header, body, signature] = session.access_token.split(".");
  const claims = JSON.parse(Buffer.from(body, "base64url").toString());
  const changed = Buffer.from(JSON.stringify({ ...claims, sub: "00000000-0000-4000-8000-000000000000" })).toString("base64url");
  await put(`${header}.${changed}.${signature}`);
  await page.goto("/leads");
  await expect(page).toHaveURL("/sign-in");
});

test("public sign-up is off", async () => {
  const { data, error } = await visitor.auth.signUp({ email: `new-${email}`, password });
  expect(error?.code).toBe("signup_disabled");
  expect(data.user).toBeNull();
});
