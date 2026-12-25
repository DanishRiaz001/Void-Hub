// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import https from "node:https";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import tls from "node:tls";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { afterEach, describe, expect, test, vi } from "vitest";
import { getCompanyReader } from "@/lib/reader";
import { fakeSiteDomains } from "@/lib/reader/fake";
import { userAgent } from "@/lib/reader/fetch-page";
import { createSafeReader, gapMs, maxPages } from "@/lib/reader/reader";
import { realClock, SiteSpacing } from "@/lib/reader/spacing";
import { fakeSearchResults } from "@/lib/search/fake";
import { toPlainDomain } from "@/lib/search";
import { fakeClock, publicIp, startSite, type Page, type Site } from "./test-site";

// Files, because the openssl that comes with macOS cannot print to the screen with "-".
function newCertificate(host: string): string {
  const folder = mkdtempSync(join(tmpdir(), "void-hub-"));
  const [key, certificate] = [join(folder, "key.pem"), join(folder, "certificate.pem")];
  try {
    execFileSync(
      "openssl",
      [
        "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", `/CN=${host}`,
        "-addext", `subjectAltName=DNS:${host}`, "-keyout", key, "-out", certificate,
      ],
      { stdio: "ignore" },
    );
    return readFileSync(key, "utf8") + readFileSync(certificate, "utf8");
  } finally {
    rmSync(folder, { recursive: true });
  }
}

let site: Site;
const start = async (pages: Record<string, Page | string>) => (site = await startSite(pages));
const redirect = (to: string, status = 302): Page => ({ status, headers: { Location: to } });

afterEach(async () => {
  vi.unstubAllEnvs();
  await site?.stop();
});

describe("a normal website", () => {
  test("reads home, contact, about and wholesale as readable text", async () => {
    await start({
      "/": `<h1>Brand</h1><a href="/pages/about-us">About</a><a href="/pages/contact">Contact</a>
        <a href="/pages/wholesale">Stockists</a><a href="/cart">Cart</a><a href="/products/hoodie">Hoodie</a>`,
      "/pages/contact": '<a href="mailto:hi@brand.example">Mail</a><script>no()</script>',
      "/pages/about-us": "<p>Dana started it.</p>",
      "/pages/wholesale": "<p>Ask us.</p>",
    });
    const reading = await site.reader().read("brand.example");
    expect(reading.problem).toBeNull();
    expect(reading.pages).toEqual([
      { url: "http://brand.example/", text: expect.stringContaining("Brand"), links: [] },
      { url: "http://brand.example/pages/contact", text: "Mail (mailto:hi@brand.example)", links: ["mailto:hi@brand.example"] },
      { url: "http://brand.example/pages/about-us", text: "Dana started it.", links: [] },
      { url: "http://brand.example/pages/wholesale", text: "Ask us.", links: [] },
    ]);
  });

  test("says who it is, with no personal details", async () => {
    await start({ "/": "Home" });
    await site.reader().read("brand.example");
    expect(site.requests.length).toBeGreaterThan(0);
    for (const { headers } of site.requests) {
      expect(headers["user-agent"]).toBe(userAgent);
      expect(headers.cookie).toBeUndefined();
      expect(headers.referer).toBeUndefined();
    }
    expect(userAgent).toContain("VOID HUB");
    expect(userAgent).not.toContain("@");
  });

  test("never leaves the company's site through a link", async () => {
    await start({ "/": '<a href="https://other.example/contact">Contact</a><a href="http://10.0.0.1/about">About</a>' });
    await site.reader().read("brand.example");
    expect(site.resolved).not.toContain("other.example");
    expect(site.paths().every((url) => url.startsWith("brand.example/"))).toBe(true);
  });

  test("uses the page's own letter set", async () => {
    await start({ "/": { type: "text/html; charset=windows-1252", body: Buffer.from("Caf\xe9", "latin1") } });
    expect((await site.reader().read("brand.example")).pages[0].text).toBe("Café");
  });
});

describe("private addresses", () => {
  const targets = ["localhost", "127.0.0.1", "10.0.0.1", "169.254.169.254"];

  test.each(targets)("refuses %s", async (target) => {
    await start({ "/": "secret" });
    const reading = await site.reader().read(target);
    expect(reading.problem?.code).toBe("blocked_address");
    expect(reading.pages).toEqual([]);
    expect(site.requests).toEqual([]);
    expect(site.connected).toEqual([]);
  });

  test.each(targets)("the real reader refuses %s", async (target) => {
    vi.stubEnv("USE_FAKES", "");
    expect((await getCompanyReader().read(target)).problem?.code).toBe("blocked_address");
  });

  test.each([...targets, "[::1]", "[::ffff:127.0.0.1]", "2130706433", "0x7f.1"])(
    "refuses a public page that redirects to %s",
    async (target) => {
      await start({ "brand.example/": redirect(`http://${target}/private`), "/private": "secret" });
      const reading = await site.reader().read("brand.example");
      expect(reading.problem?.code).toBe("blocked_address");
      expect(reading.pages).toEqual([]);
      expect(site.paths()).toEqual(["brand.example/robots.txt", "brand.example/"]);
    },
  );

  test.each(["127.0.0.1", "10.0.0.1", "169.254.169.254", "::1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "fd00::1"])(
    "refuses a public name that leads to %s, also after a redirect",
    async (address) => {
      await start({ "brand.example/": redirect("http://inside.example/private"), "/private": "secret" });
      const answers = { "inside.example": [address] };
      expect((await site.reader(answers).read("inside.example")).problem?.code).toBe("blocked_address");
      expect(site.requests).toEqual([]);
      expect((await site.reader(answers).read("brand.example")).problem?.code).toBe("blocked_address");
      expect(site.paths().some((url) => url.startsWith("inside.example"))).toBe(false);
    },
  );

  test("refuses a name when only one of its addresses is private", async () => {
    await start({ "/": "secret" });
    const reading = await site.reader({ "brand.example": [publicIp, "10.0.0.1"] }).read("brand.example");
    expect(reading.problem?.code).toBe("blocked_address");
    expect(site.requests).toEqual([]);
  });

  test("refuses a robots.txt that redirects to a private address", async () => {
    await start({ "brand.example/robots.txt": redirect("http://169.254.169.254/x"), "/": "Home" });
    expect((await site.reader().read("brand.example")).problem?.code).toBe("blocked_address");
    expect(site.paths()).toEqual(["brand.example/robots.txt"]);
  });

  test("a name that changes to a private address between requests is refused", async () => {
    await start({ "/": "secret" });
    const answers = { "brand.example": () => (site.requests.length > 0 ? ["127.0.0.1"] : [publicIp]) };
    const reading = await site.reader(answers).read("brand.example");
    expect(reading.problem?.code).toBe("blocked_address");
    expect(site.paths()).toEqual(["brand.example/robots.txt"]);
  });

  test("connects to the checked address and never looks the name up a second time", async () => {
    await start({ "/": "Home" });
    await site.reader().read("brand.example");
    expect(site.connected.length).toBe(site.resolved.length);
    expect(new Set(site.connected)).toEqual(new Set([`${publicIp}:443`, `${publicIp}:80`]));
  });

  test("the test network cannot be used on a live website", () => {
    vi.stubEnv("NODE_ENV", "production");
    const network = { resolve: async () => [publicIp], route: () => ({ host: "127.0.0.1", port: 1 }) };
    expect(() => createSafeReader({ network })).toThrow(/cannot be replaced/);
  });
});

describe("robots.txt", () => {
  test("reads nothing when robots.txt forbids it", async () => {
    await start({ "/robots.txt": "User-agent: *\nDisallow: /", "/": "Home" });
    const reading = await site.reader().read("brand.example");
    expect(reading.problem?.code).toBe("robots");
    expect(reading.pages).toEqual([]);
    expect(site.paths()).toEqual(["brand.example/robots.txt"]);
  });

  test("skips only the pages that are forbidden", async () => {
    await start({ "/robots.txt": "User-agent: VoidHubReader\nDisallow: /contact", "/": "Home", "/contact": "x", "/about": "Us" });
    const reading = await site.reader().read("brand.example");
    expect(reading.pages.map(({ text }) => text)).toEqual(["Home", "Us"]);
    expect(reading.skipped.map(({ url, problem }) => [url, problem.code])).toContainEqual(["http://brand.example/contact", "robots"]);
    expect(site.paths()).not.toContain("brand.example/contact");
  });

  test("checks the robots.txt of the site a redirect leads to", async () => {
    await start({
      "brand.example/": redirect("http://new-brand.example/"),
      "new-brand.example/robots.txt": "User-agent: *\nDisallow: /",
      "new-brand.example/": "Home",
    });
    expect((await site.reader().read("brand.example")).problem?.code).toBe("robots");
    expect(site.paths()).not.toContain("new-brand.example/");
  });

  test.each([
    [404, null],
    [410, null],
    [401, "robots"],
    [403, "robots"],
    [500, "robots"],
    [429, "busy"],
    [503, "busy"],
  ])("a robots.txt that answers %i gives %s", async (status, code) => {
    await start({ "/robots.txt": { status }, "/": "Home" });
    const reading = await site.reader().read("brand.example");
    expect(reading.problem?.code ?? null).toBe(code);
    expect(reading.pages.length).toBe(code ? 0 : 1);
  });

  test("an unreachable robots.txt means the site is not read", async () => {
    await start({ "/robots.txt": { handle: (response) => response.destroy() }, "/": "Home" });
    const reading = await site.reader().read("brand.example");
    expect(reading.problem?.code).toBe("unreachable");
    expect(site.paths()).not.toContain("brand.example/");
  });

  test("a very long crawl delay means the site is not read", async () => {
    await start({ "/robots.txt": "User-agent: *\nCrawl-delay: 60", "/": "Home" });
    expect((await site.reader().read("brand.example")).problem?.code).toBe("robots");
  });
});

describe("limits", () => {
  test("reads at most 5 pages", async () => {
    const links = Array.from({ length: 30 }, (_, i) => `<a href="/contact-${i}">Contact</a><a href="/about-${i}">About</a>`);
    const pages: Record<string, Page | string> = { "/": links.join("") };
    for (let i = 0; i < 30; i++) pages[`/contact-${i}`] = pages[`/about-${i}`] = `Page ${i}`;
    await start({ ...pages, "/wholesale": "Wholesale" });
    const reading = await site.reader().read("brand.example");
    expect(maxPages).toBe(5);
    expect(reading.pages).toHaveLength(5);
    expect(site.paths().filter((url) => !url.endsWith("/robots.txt"))).toHaveLength(5);
  });

  test("waits 2 seconds between requests to one site, also for redirects", async () => {
    await start({ "brand.example/": redirect("http://www.brand.example/"), "www.brand.example/": "Home" });
    await site.reader().read("brand.example");
    const times = site.requests.map(({ at }) => at);
    expect(times).toHaveLength(7);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(gapMs);
  });

  test("two readings at once share the 2 second gap, on the real clock", async () => {
    vi.useFakeTimers();
    try {
      const spacing = new SiteSpacing(realClock);
      const turns: number[] = [];
      const begin = performance.now();
      const reading = async () => {
        for (let i = 0; i < 3; i++) {
          await spacing.wait("brand.example", gapMs);
          turns.push(performance.now() - begin);
        }
      };
      const both = Promise.all([reading(), reading()]);
      await vi.advanceTimersByTimeAsync(20_000);
      await both;
      expect(turns).toEqual([0, 2000, 4000, 6000, 8000, 10_000]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("obeys a crawl delay longer than 2 seconds", async () => {
    await start({ "/robots.txt": "User-agent: *\nCrawl-delay: 7", "/": "Home" });
    await site.reader().read("brand.example");
    const times = site.requests.map(({ at }) => at);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(7000);
  });

  test("different sites do not wait for each other", async () => {
    const clock = fakeClock();
    const spacing = new SiteSpacing(clock);
    const begin = clock.now();
    await spacing.wait("a.example", gapMs);
    await spacing.wait("b.example", gapMs);
    expect(clock.now() - begin).toBe(0);
    await spacing.wait("a.example", gapMs);
    expect(clock.now() - begin).toBe(gapMs);
  });

  const large = "a".repeat(300_000);
  test.each<[string, Page]>([
    ["with a stated size", { body: large }],
    ["without a stated size", { handle: (response) => void response.writeHead(200, { "Content-Type": "text/html" }).write(large) }],
    ["packed with gzip", { body: gzipSync(large), headers: { "Content-Encoding": "gzip" } }],
    ["packed with brotli", { body: brotliCompressSync(large), headers: { "Content-Encoding": "br" } }],
  ])("stops at the size limit: %s", async (_name, page) => {
    await start({ "/": page });
    const reading = await site.reader({}, { maxBytes: 100_000 }).read("brand.example");
    expect(reading.problem?.code).toBe("too_large");
    expect(reading.pages).toEqual([]);
  });

  test("the normal limits are 10 seconds and 2 MB, and stop a packed 50 MB page", async () => {
    const { normalLimits } = await import("@/lib/reader/reader");
    expect(normalLimits).toMatchObject({ timeoutMs: 10_000, maxBytes: 2 * 1024 * 1024 });
    const bomb = gzipSync(Buffer.alloc(50 * 1024 * 1024, "a"));
    expect(bomb.length).toBeLessThan(100_000);
    await start({ "/": { body: bomb, headers: { "Content-Encoding": "gzip" } } });
    expect((await site.reader().read("brand.example")).problem?.code).toBe("too_large");
  });

  test("reads a packed page of normal size", async () => {
    await start({ "/": { body: gzipSync("<p>Packed</p>"), headers: { "Content-Encoding": "gzip" } } });
    expect((await site.reader().read("brand.example")).pages[0].text).toBe("Packed");
  });

  test.each<[string, Page]>([
    ["never answers", { handle: () => {} }],
    [
      "sends one letter at a time",
      {
        handle: (response) => {
          response.writeHead(200, { "Content-Type": "text/html" });
          const timer = setInterval(() => response.write("a"), 10);
          response.on("close", () => clearInterval(timer));
        },
      },
    ],
  ])("stops at the time limit when a page %s", async (_name, page) => {
    await start({ "/": page });
    const started = performance.now();
    const reading = await site.reader({}, { timeoutMs: 200 }).read("brand.example");
    expect(reading.problem?.code).toBe("timeout");
    expect(performance.now() - started).toBeLessThan(2000);
  });

  test("the time limit covers the name lookup", async () => {
    const network = { resolve: () => new Promise<string[]>(() => {}), route: () => ({ host: "127.0.0.1", port: 1 }) };
    const reading = await createSafeReader({ network, clock: fakeClock(), limits: { timeoutMs: 50 } }).read("brand.example");
    expect(reading.problem?.code).toBe("timeout");
  });

  test("stops after a few redirects and on a loop", async () => {
    const pages: Record<string, Page> = { "loop.example/": redirect("/") };
    for (let i = 0; i < 20; i++) pages[i === 0 ? "brand.example/" : `/${i}`] = redirect(`/${i + 1}`);
    await start(pages);
    expect((await site.reader().read("brand.example")).problem?.code).toBe("too_many_redirects");
    expect(site.paths().filter((url) => !url.endsWith("/robots.txt"))).toHaveLength(6);
    expect((await site.reader().read("loop.example")).problem?.code).toBe("too_many_redirects");
  });

  test.each(["image/png", "application/pdf", "application/json", ""])("does not read content of type %j", async (type) => {
    await start({ "/": { type, body: "data" } });
    expect((await site.reader().read("brand.example")).problem?.code).toBe("not_text");
  });

  test.each([
    ["https://www.instagram.com/brand", "skipped_site"],
    ["ftp://brand.example/", "bad_address"],
    ["http://user:pass@brand.example/", "bad_address"],
    ["http://brand.example:8080/", "bad_address"],
  ])("does not follow a redirect to %s", async (to, code) => {
    await start({ "/": redirect(to) });
    expect((await site.reader().read("brand.example")).problem?.code).toBe(code);
    expect(site.requests).toHaveLength(2);
  });

  test("stops at a page that needs a sign-in, and when the site says slow down", async () => {
    await start({ "/": { status: 401 } });
    expect((await site.reader().read("brand.example")).problem?.code).toBe("refused");
    await site.stop();
    await start({ "/": "Home", "/contact": { status: 429 }, "/about": "Us" });
    const reading = await site.reader().read("brand.example");
    expect(reading.pages).toHaveLength(1);
    expect(reading.problem?.code).toBe("busy");
    expect(site.paths()).not.toContain("brand.example/about");
  });

  test("can be stopped by the caller", async () => {
    await start({ "/": "Home" });
    expect((await site.reader().read("brand.example", { signal: AbortSignal.abort() })).problem?.code).toBe("stopped");
    expect(site.requests).toEqual([]);
  });
});

test("https asks for the site by name at the checked address and refuses a wrong certificate", async () => {
  await start({ "/": "Home" });
  const pem = newCertificate("other.example");
  const names: string[] = [];
  let answered = 0;
  const context = tls.createSecureContext({ key: pem, cert: pem });
  const secure = tls.createServer({ SNICallback: (name, done) => (names.push(name), done(null, context)) }, (socket) => {
    socket.on("data", () => answered++);
  });
  secure.on("tlsClientError", () => {});
  const closed = createServer();
  await new Promise<void>((done) => secure.listen(0, "127.0.0.1", done));
  await new Promise<void>((done) => closed.listen(0, "127.0.0.1", done));
  const closedPort = (closed.address() as AddressInfo).port;
  await new Promise<void>((done) => closed.close(() => done()));
  const network = {
    resolve: async () => [publicIp],
    route: (_address: string, port: number) => ({
      host: "127.0.0.1",
      port: port === 443 ? (secure.address() as AddressInfo).port : closedPort,
    }),
  };
  vi.stubEnv("NODE_TLS_REJECT_UNAUTHORIZED", "0");
  const reading = await createSafeReader({ network, clock: fakeClock() }).read("brand.example");
  secure.close();
  expect(names).toEqual(["brand.example", "www.brand.example"]);
  expect(answered).toBe(0);
  expect(reading.problem?.code).toBe("unreachable");
});

test("https works when the certificate belongs to the site", async () => {
  await start({});
  const pem = newCertificate("brand.example");
  const certificate = pem.slice(pem.indexOf("-----BEGIN CERTIFICATE"));
  const hosts: (string | undefined)[] = [];
  const secure = https.createServer({ key: pem, cert: certificate }, (request, response) => {
    hosts.push(request.headers.host);
    response.writeHead(request.url === "/" ? 200 : 404, { "Content-Type": "text/html" }).end("Safe home");
  });
  await new Promise<void>((done) => secure.listen(0, "127.0.0.1", done));
  const { port } = secure.address() as AddressInfo;
  const network = { resolve: async () => [publicIp], route: () => ({ host: "127.0.0.1", port }) };
  const usual = tls.getCACertificates("default");
  tls.setDefaultCACertificates([...usual, certificate]);
  try {
    const reading = await createSafeReader({ network, clock: fakeClock() }).read("brand.example");
    expect(reading.pages).toEqual([{ url: "https://brand.example/", text: "Safe home", links: [] }]);
    expect(new Set(hosts)).toEqual(new Set(["brand.example"]));
  } finally {
    tls.setDefaultCACertificates(usual);
    secure.close();
  }
});

describe("the fake reader", () => {
  test("has pages for every fake search result", async () => {
    vi.stubEnv("USE_FAKES", "true");
    const reader = getCompanyReader();
    expect(reader.name).toBe("fake");
    const domains = fakeSearchResults.map(({ url }) => toPlainDomain(url)!);
    expect([...fakeSiteDomains].sort()).toEqual([...domains].sort());
    for (const domain of domains) {
      const { pages, problem } = await reader.read(domain);
      expect(problem).toBeNull();
      expect(pages.length).toBeGreaterThan(0);
      expect(pages.length).toBeLessThanOrEqual(maxPages);
      for (const page of pages) expect(page.url.startsWith(`https://${domain}/`)).toBe(true);
    }
    expect((await reader.read("nobody.example")).problem?.code).toBe("unreachable");
    expect((await reader.read("localhost")).problem?.code).toBe("blocked_address");
  });

  test("is refused on the live website, and is not used by accident", () => {
    vi.stubEnv("USE_FAKES", "true");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(() => getCompanyReader()).toThrow(/not allowed on the live website/);
    vi.stubEnv("USE_FAKES", "");
    expect(getCompanyReader().name).toBe("website");
  });
});
