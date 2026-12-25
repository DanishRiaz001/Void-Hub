import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const email = `layout-${randomBytes(6).toString("hex")}@test.example`;
const password = randomBytes(18).toString("base64url");

// The normal test server runs without SHOW_COMPONENTS_PAGE, so this second one is needed to see that page.
const componentsServer = "http://localhost:3101";

const widths = [390, 768, 1360];
const height = 844;
const deskPages = [
  { name: "today", path: "/", title: "Today" },
  { name: "find-buyers", path: "/find-buyers", title: "Find buyers" },
  { name: "scout", path: "/scout", title: "Scout" },
  { name: "leads", path: "/leads", title: "Leads" },
  { name: "messages", path: "/messages", title: "Messages" },
  { name: "products", path: "/products", title: "Products" },
  { name: "orders", path: "/orders", title: "Orders" },
  { name: "settings", path: "/settings", title: "Settings" },
];
const signedInPages = [
  ...deskPages,
  { name: "not-found", path: "/leads/123", title: "Page not found" },
  { name: "components", path: `${componentsServer}/components`, title: "Parts of the app" },
];
const signInPage = { name: "sign-in", path: "/sign-in", title: "Sign in to VOID HUB" };

let userId = "";
let server: ChildProcess;
let state: Awaited<ReturnType<BrowserContext["storageState"]>>;

test.beforeAll(async ({ browser, baseURL }) => {
  expect(new URL(url).hostname).toBe("127.0.0.1");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;

  server = spawn("node_modules/.bin/next", ["start", "--port", "3101"], {
    env: { ...process.env, SHOW_COMPONENTS_PAGE: "on" },
    stdio: "ignore",
  });
  await expect
    .poll(() => fetch(`${componentsServer}/sign-in`).then((answer) => answer.status, () => 0), { timeout: 20_000 })
    .toBe(200);

  const page = await browser.newPage({ baseURL });
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  state = await page.context().storageState();
  await page.close();
});

test.afterAll(async () => {
  server?.kill();
  if (userId) await admin.auth.admin.deleteUser(userId);
});

async function useSession(page: Page) {
  await page.context().addCookies(state.cookies);
}

function findProblems() {
  const controls = "a[href], button, input, select, textarea";
  const problems: string[] = [];
  const page = document.documentElement;
  if (page.scrollWidth > window.innerWidth) problems.push(`page is ${page.scrollWidth} wide`);

  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const rgba = (colour: string) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = colour;
    canvas.fillRect(0, 0, 1, 1);
    return [...canvas.getImageData(0, 0, 1, 1).data];
  };
  const light = (colour: number[]) => {
    const [r, g, b] = colour.slice(0, 3).map((part) => {
      const value = part / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const backgroundOf = (element: Element | null): number[] => {
    if (!element) return [255, 255, 255, 255];
    const colour = rgba(getComputedStyle(element).backgroundColor);
    return colour[3] === 255 ? colour : backgroundOf(element.parentElement);
  };

  for (const element of document.body.querySelectorAll<HTMLElement>("*")) {
    const text = (element.innerText ?? "").trim();
    const name = `${element.tagName.toLowerCase()} "${(text || element.getAttribute("name") || "").slice(0, 40)}"`;
    const rect = element.getBoundingClientRect();
    if (!element.checkVisibility() || rect.width <= 1 || rect.height <= 1) continue;
    if (element.closest("caption, thead")?.matches(".sr-only") && getComputedStyle(element.closest("table")!).display === "block") continue;

    const style = getComputedStyle(element);
    const cutsX = style.overflowX !== "visible" && element.scrollWidth > element.clientWidth + 1;
    const cutsY = style.overflowY !== "visible" && element.scrollHeight > element.clientHeight + 1;
    if (text && (cutsX || cutsY)) problems.push(`${name} is cut off`);

    if (element.matches(controls)) {
      if (element.scrollWidth > element.clientWidth + 1 && !element.matches("input, select")) {
        problems.push(`${name} is too narrow for its text`);
      }
      const target = element.matches("[type=checkbox]") ? element.closest("label")! : element;
      const { height } = target.getBoundingClientRect();
      if (height < 44) problems.push(`${name} is only ${height} px high`);
    }

    const texts = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
    for (const node of texts) {
      for (const word of node.textContent!.matchAll(/[^\s@-]+/g)) {
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const place = range.getBoundingClientRect();
        if (place.right > window.innerWidth) problems.push(`"${word[0]}" is outside the page`);
        if (!node.textContent!.includes("@") && range.getClientRects().length > 1) problems.push(`"${word[0]}" is split`);
      }
    }
    if (texts.length > 0 && !element.closest(":disabled")) {
      const [a, b] = [light(rgba(style.color)), light(backgroundOf(element))];
      const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (contrast < 4.5) problems.push(`${name} has contrast ${contrast.toFixed(2)}`);
    }
  }
  return problems;
}

async function checkLook(page: Page, { name, path, title }: (typeof signedInPages)[number], width: number) {
  await page.setViewportSize({ width, height });
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain("Schibsted Grotesk");
  expect(await page.evaluate(findProblems)).toEqual([]);

  // A window as tall as the page keeps the phone bar at the bottom of the picture.
  const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width, height: pageHeight });
  await page.screenshot({ path: `test-results/screens/${name}-${width}.png`, fullPage: true });
  await page.setViewportSize({ width, height });
}

async function checkTabOrder(page: Page) {
  const total = await page.evaluate(() => {
    const controls = [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea")].filter(
      (element) => element.checkVisibility() && !element.matches(":disabled"),
    );
    controls.forEach((element, index) => (element.dataset.order = String(index)));
    return controls.length;
  });
  for (let index = 0; index < total; index++) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement;
      const { left, top, width, height } = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const onTop = document.elementFromPoint(left + width / 2, top + height / 2);
      return {
        order: element.dataset.order,
        ring: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
        inView: element.contains(onTop) || onTop?.closest("label")?.contains(element) === true,
      };
    });
    expect(focused).toEqual({ order: String(index), ring: "solid 3px rgb(242, 177, 52)", inView: true });
  }
}

for (const width of widths) {
  for (const item of signedInPages) {
    test(`${item.name} looks right and works by keyboard at ${width} px`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await useSession(page);
      await checkLook(page, item, width);
      await checkTabOrder(page);
      expect(errors).toEqual([]);
    });
  }

  test(`sign-in looks right and works by keyboard at ${width} px`, async ({ page }) => {
    await checkLook(page, signInPage, width);
    await checkTabOrder(page);
  });
}

test("Enter opens every link in the side menu, and the open page is marked", async ({ page }) => {
  await useSession(page);
  await page.setViewportSize({ width: 1360, height });
  await page.goto("/settings");
  const menu = page.getByRole("navigation", { name: "Main" });
  await expect(menu.getByRole("link")).toHaveText(deskPages.map(({ title }) => title));
  for (const { path, title } of deskPages) {
    await menu.getByRole("link", { name: title }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    await expect(menu.locator("[aria-current=page]")).toHaveText([title]);
  }
});

test("on a phone every page can be opened with Enter", async ({ page }) => {
  await useSession(page);
  await page.setViewportSize({ width: 390, height });
  await page.goto("/settings");
  const bar = page.getByRole("navigation", { name: "Main" });
  const more = page.getByRole("navigation", { name: "More pages" });
  await expect(bar.getByRole("link")).toHaveText(["Today", "Find", "Leads", "Messages", "Orders"]);
  await expect(more.getByRole("link")).toHaveText(["Scout", "Products", "Settings"]);
  for (const { path, title } of deskPages) {
    const link = page.getByRole("navigation").locator(`a[href="${path}"]`).filter({ visible: true });
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    await expect(link).toHaveAttribute("aria-current", "page");
  }
});

test("the skip link jumps over the menu", async ({ page }) => {
  await useSession(page);
  await page.setViewportSize({ width: 1360, height });
  await page.goto("/messages");
  // The page shows a loading screen first. Wait for the real page, as a person would.
  await expect(page.getByRole("main").getByRole("link", { name: "See your leads" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to the page" })).toBeFocused();
  await expect(page.getByRole("link", { name: "Skip to the page" })).toBeInViewport();
  await page.keyboard.press("Enter");
  // The jump must land on the page itself before the next key, or the next key starts from the old place.
  await expect(page).toHaveURL(/#content$/);
  await expect(page.getByRole("main")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("main").getByRole("link", { name: "See your leads" })).toBeFocused();
});

test("Space ticks and clears a checkbox", async ({ page }) => {
  await useSession(page);
  await page.goto(`${componentsServer}/components`);
  const box = page.getByRole("checkbox", { name: "Repeat this search every morning" });
  await box.focus();
  await expect(box).toBeChecked();
  await page.keyboard.press("Space");
  await expect(box).not.toBeChecked();
  await page.keyboard.press("Space");
  await expect(box).toBeChecked();
});

test("the component page does not exist unless it is switched on", async ({ page }) => {
  await page.goto(`${componentsServer}/components`);
  await expect(page).toHaveURL(`${componentsServer}/sign-in`);

  await useSession(page);
  expect((await page.goto("/components"))?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(page.getByText("Parts of the app")).toHaveCount(0);
  expect((await page.goto(`${componentsServer}/components`))?.status()).toBe(200);
});
