// @vitest-environment node
import { expect, test, vi } from "vitest";
import { createCertificateSource, getNewSiteSource, mostNewSites, newSitesFrom } from "@/lib/scout/new-sites";

const now = new Date("2026-12-25T10:00:00Z");
// The shape of a real answer from crt.sh, with made-up names.
const record = (name_value: string, not_before = "2026-12-20T23:04:01") => ({
  issuer_ca_id: 432477, issuer_name: "C=US, O=Let's Encrypt, CN=YR2", common_name: name_value.split("\n")[0], name_value, id: 30083766354,
  not_before, not_after: "2027-03-20T23:04:00", serial_number: "05c2", result_count: 2,
});
const domains = (records: object[]) => newSitesFrom(records, now).map(({ domain }) => domain);

test("keeps the bought domain, once, with the time of its first certificate", () => {
  const sites = newSitesFrom([record("kerbstreetwear.com\nwww.kerbstreetwear.com\n*.kerbstreetwear.com"), record("shop.kerbstreetwear.com", "2026-12-18T01:00:00")], now);
  expect(sites).toEqual([{ domain: "kerbstreetwear.com", firstSeen: new Date("2026-12-18T01:00:00Z") }]);
});

test("a domain with an older certificate is not new", () => {
  expect(domains([record("oldapparel.com"), record("www.oldapparel.com", "2026-10-01T00:00:00")])).toEqual([]);
  expect(domains([record("futureapparel.com", "2027-01-01T00:00:00"), record("strangeapparel.com", "yesterday")])).toEqual([]);
});

test("places at a hosting service, other words and social sites are left out", () => {
  expect(
    domains([
      record("*.streetwear-postgres-production--mmff98bkfx4d.addon.code.run"),
      record("kerb-clothing.myshopify.com"),
      record("clothing.wordpress.com"),
      record("clothing.kerb-loop.com"),
      record("Info <a@kerbclothing.com>"),
    ]),
  ).toEqual([]);
});

test("at most 20 come back, newest first", () => {
  const many = Array.from({ length: 30 }, (_, index) => record(`brand${index}clothing.com`, `2026-12-${String(12 + (index % 12)).padStart(2, "0")}T00:00:00`));
  const sites = newSitesFrom(many, now);
  expect(sites).toHaveLength(mostNewSites);
  expect(sites.map(({ firstSeen }) => +firstSeen)).toEqual(sites.map(({ firstSeen }) => +firstSeen).sort((a, b) => b - a));
});

const look = (send: typeof fetch, more = {}) => createCertificateSource({ fetch: send, ...more }).find("streetwear", { now });

test("one request, no redirects", async () => {
  const send = vi.fn<typeof fetch>(async () => Response.json([record("kerbstreetwear.com")]));
  expect(await look(send)).toHaveLength(1);
  expect(send).toHaveBeenCalledTimes(1);
  const [url, options] = send.mock.calls[0];
  expect(String(url)).toBe("https://crt.sh/?q=%25streetwear%25&output=json&exclude=expired");
  expect(options).toMatchObject({ redirect: "error" });
});

test("a slow, broken, strange or huge answer is one known problem", async () => {
  const slow: typeof fetch = (_url, options) => new Promise((_, reject) => options!.signal!.addEventListener("abort", () => reject(new Error("cut off"))));
  await expect(look(slow, { timeoutMs: 20 })).rejects.toMatchObject({ name: "NewSitesError", message: "too slow" });
  for (const send of [
    async () => { throw new TypeError("fetch failed"); },
    async () => new Response("busy", { status: 502 }),
    async () => new Response("<html>"),
    async () => Response.json({ error: "x" }),
  ]) await expect(look(send)).rejects.toMatchObject({ name: "NewSitesError" });
  await expect(look(async () => new Response("x".repeat(2000)), { mostBytes: 1000 })).rejects.toMatchObject({ message: "the answer is too big" });
});

test("practice mode uses made-up addresses", () => {
  vi.stubEnv("USE_FAKES", "true");
  expect(getNewSiteSource().name).toBe("fake");
  vi.stubEnv("USE_FAKES", "");
  expect(getNewSiteSource().name).toBe("certificates");
  vi.unstubAllEnvs();
});
