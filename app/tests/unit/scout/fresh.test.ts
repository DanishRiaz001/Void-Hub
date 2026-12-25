import { expect, test } from "vitest";
import { businessesIn, mayBeBusiness, nextFreshSearch } from "@/lib/scout/fresh";
import type { ScoutProduct } from "@/lib/scout/gaps";

const rules = { US: "allowed", CA: "check", GB: "check", DE: "blocked", AT: "blocked" } as const;
const now = new Date("2026-12-25T10:00:00Z");
const tracksuit: ScoutProduct = { id: "t", name: "Tracksuit", category: "clothing" };
const at = (url: string, title = "A") => ({ url, title, description: "" });

test("the turns go through every phrase and every country that is not blocked", () => {
  const turns = Array.from({ length: 60 }, (_, turn) => nextFreshSearch(turn, [tracksuit], rules)!);
  expect(turns[0]).toEqual({ phrase: 'new streetwear brand launch "now live" tracksuit USA', country: "US" });
  expect(new Set(turns.map(({ country }) => country))).toEqual(new Set(["US", "GB", "CA", "NL"]));
  expect(turns.filter(({ country }) => country === "US").length).toBe(30);
  expect(new Set(turns.map(({ phrase }) => phrase)).size).toBe(20);
  expect(turns.some(({ phrase }) => phrase.includes("{"))).toBe(false);
});

test("without a product or an open country there is nothing to search", () => {
  expect(nextFreshSearch(0, [], rules)).toBeNull();
  const closed = Object.fromEntries(["US", "GB", "CA", "NL", "DE", "AT"].map((code) => [code, "blocked" as const]));
  expect(nextFreshSearch(0, [tracksuit], closed)).toBeNull();
});

test("a page becomes the business's own domain, once, and writers and social sites are left out", () => {
  const finds = businessesIn(
    [
      at("https://www.kerb-loop.com/pages/launch", "Kerb Loop | Now live"),
      at("https://shop.kerb-loop.com/", "Again"),
      at("https://www.instagram.com/kerbloop"),
      at("https://www.prnewswire.com/news/kerb-loop"),
      at("https://www.springfieldnews.com/new-boutique"),
      at("https://new-tram.myshopify.com/"),
      at("https://laterne.de/"),
      at("not an address at all"),
    ],
    rules,
    now,
  );
  expect(finds.map(({ domain, name }) => [domain, name])).toEqual([["kerb-loop.com", "Kerb Loop"], ["new-tram.myshopify.com", "A"]]);
  expect(finds[0]).toMatchObject({ source: "web_search", first_seen: now.toISOString() });
});

test("only an ending of a blocked country is refused", () => {
  expect(mayBeBusiness("mode.at", rules)).toBe(false);
  expect(mayBeBusiness("mode.co.uk", rules)).toBe(true);
  expect(mayBeBusiness("press-print.com", rules)).toBe(true);
});
