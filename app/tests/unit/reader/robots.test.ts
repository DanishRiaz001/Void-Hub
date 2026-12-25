// @vitest-environment node
import { expect, test } from "vitest";
import { parseRobots } from "@/lib/reader/robots";

const allows = (text: string, path: string) => parseRobots(text, "VoidHubReader").allows(path);

test.each([
  ["", "/", true],
  ["<html>not robots</html>", "/", true],
  ["User-agent: *\nDisallow: /", "/", false],
  ["User-agent: *\nDisallow:", "/contact", true],
  ["user-AGENT : *\r\nDISALLOW : /private # note", "/private/x", false],
  ["\uFEFFUser-agent: *\nDisallow: /", "/contact", false],
  ["User-agent: *\nDisallow: /\nAllow: /contact", "/contact", true],
  ["User-agent: *\nAllow: /contact\nDisallow: /contact", "/contact", true],
  ["User-agent: *\nDisallow: /a\nAllow: /a/b\nDisallow: /a/b/c", "/a/b/c", false],
  ["User-agent: *\nDisallow: /\n\nUser-agent: voidhubreader\nDisallow: /cart", "/contact", true],
  ["User-agent: VoidHubReader/2.0\nDisallow: /", "/contact", false],
  ["User-agent: Other\nDisallow: /", "/contact", true],
  ["User-agent: Other\nUser-agent: VoidHubReader\nDisallow: /", "/contact", false],
  ["User-agent: VoidHubReader\nDisallow: /a\n\nUser-agent: VoidHubReader\nDisallow: /b", "/b", false],
  ["Sitemap: https://x.example/s.xml\nUser-agent: *\nSitemap: https://x.example/t.xml\nUser-agent: Other\nDisallow: /", "/", false],
  ["User-agent: *\nDisallow: /*.php$", "/a/index.php", false],
  ["User-agent: *\nDisallow: /*.php$", "/a/index.php?x=1", true],
  ["User-agent: *\nDisallow: /*?", "/contact?ref=1", false],
  ["User-agent: *\nDisallow: /a*b*c", "/a-x-b-y-c-z", false],
  ["User-agent: *\nDisallow: /a$", "/ab", true],
  ["User-agent: *\nDisallow: /über", "/%C3%BCber", false],
  ["User-agent: *\nDisallow: /%63ontact", "/contact", false],
  ["User-agent: *\nDisallow: contact", "/contact", false],
])("%j on %s: %s", (text, path, expected) => expect(allows(text, path)).toBe(expected));

test("reads the crawl delay of the group that applies", () => {
  const text = "User-agent: Slowpoke\nCrawl-delay: 60\n\nUser-agent: *\nCrawl-delay: 4.5\nDisallow:";
  expect(parseRobots(text, "VoidHubReader").delaySeconds).toBe(4.5);
  expect(parseRobots("User-agent: *\nCrawl-delay: soon", "VoidHubReader").delaySeconds).toBe(0);
});

test("a hostile file is handled quickly", () => {
  const text = `User-agent: *\n${`Disallow: /${"*a".repeat(500)}b\n`.repeat(1000)}`;
  const rules = parseRobots(text, "VoidHubReader");
  const started = performance.now();
  expect(rules.allows(`/${"a".repeat(2000)}`)).toBe(true);
  expect(performance.now() - started).toBeLessThan(2000);
});
