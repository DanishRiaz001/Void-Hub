import { expect, test } from "vitest";
import { findGaps, type PastSearch, type ScoutProduct } from "@/lib/scout/gaps";

const now = new Date("2026-12-25T10:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const hoodies: ScoutProduct = { id: "hoodies", name: "Hoodies", category: "clothing" };
const scrubs: ScoutProduct = { id: "scrubs", name: "Scrubs", category: "uniform" };
const rules = { US: "allowed", CA: "check", GB: "check", DE: "blocked", AT: "blocked" } as const;
const past = (change: Partial<PastSearch>): PastSearch => ({
  id: "s", buyer_type: "Clothing brands", country: "US", product_id: "hoodies", searched_at: daysAgo(1), finished: true, added: 5, good: 0, ...change,
});
const find = (products: ScoutProduct[], searches: PastSearch[], most = 100) => findGaps({ products, rules, searches, now }, most);
const american = (gone: Partial<PastSearch> = {}) =>
  ["Clothing brands", "Online stores", "Print shops", "Uniform shops"].map((buyer_type) => past({ buyer_type, ...gone }));

test("blocked countries are never chosen, and allowed countries come first", () => {
  const countries = find([hoodies, scrubs], []).map(({ country }) => country);
  expect(countries).not.toContain("DE");
  expect(countries).not.toContain("AT");
  expect(countries.lastIndexOf("US")).toBeLessThan(countries.findIndex((country) => country !== "US"));
  expect(new Set(countries)).toEqual(new Set(["US", "GB", "CA", "NL"]));
});

test("a country that becomes blocked is left out, and one without a rule counts as check", () => {
  const all = findGaps({ products: [hoodies], rules: { US: "blocked", GB: "allowed" }, searches: [], now }, 100).map(({ country }) => country);
  expect(all).not.toContain("US");
  expect(all[0]).toBe("GB");
  expect(all).toContain("NL");
});

test("something never searched comes first, with a plain reason", () => {
  const [first] = find([hoodies], american().slice(0, 3));
  expect(first).toMatchObject({ buyerType: "Uniform shops", country: "US", searchId: null, reason: "Nobody has looked for uniform shops in the United States yet." });
  expect(first.phrases).toHaveLength(4);
  expect(find([scrubs], [past({ buyer_type: "Uniform shops", product_id: "scrubs" }), past({ buyer_type: "Online stores", product_id: "scrubs" }), past({ buyer_type: "Medical suppliers", product_id: "scrubs" }), ...["Uniform shops", "Medical suppliers", "Online stores"].map((buyer_type) => past({ buyer_type, country: "GB", product_id: "scrubs" }))])[0].reason)
    .toBe("Nobody has looked for uniform shops in Canada yet.");
});

test("the list spreads over buyer types before it comes back with another product", () => {
  const gaps = find([hoodies, { ...hoodies, id: "suits", name: "Tracksuits" }], [], 5);
  expect(gaps.map(({ buyerType }) => buyerType)).toEqual(["Clothing brands", "Online stores", "Print shops", "Uniform shops", "Clothing brands"]);
  expect(gaps[4].reason).toBe("Nobody has looked for clothing brands in the United States who may want Tracksuits yet.");
});

test("fresh searches rest, old ones and searches with many good matches come back", () => {
  const inUs = (searches: PastSearch[]) => find([hoodies], searches).filter(({ country }) => country === "US");
  expect(inUs(american())).toEqual([]);
  expect(inUs(american({ searched_at: daysAgo(10), good: 2 }))).toEqual([]);
  expect(inUs(american({ searched_at: daysAgo(10), good: 7, added: 0 }))).toEqual([]);
  expect(inUs(american({ searched_at: daysAgo(10), good: 7 }))[0]).toMatchObject({ searchId: "s", reason: "The search for clothing brands in the United States brought 7 good matches, so there may be more." });
  expect(inUs(american({ searched_at: daysAgo(45) }))[0].reason).toBe("The last search for clothing brands in the United States was 45 days ago.");
  expect(inUs(american({ searched_at: daysAgo(2), finished: false }))[0].reason).toMatch(/did not finish/);
  expect(inUs(american({ searched_at: daysAgo(0), finished: false }))).toEqual([]);
});

test("pairs that make no sense and names that cannot be searched are left out", () => {
  expect(find([hoodies], []).map(({ buyerType }) => buyerType)).not.toContain("Motorcycle shops");
  expect(find([{ id: "suit", name: "Leather suit", category: "motorbike" }], [])[0].buyerType).toBe("Motorcycle shops");
  expect(find([{ ...hoodies, name: "!!!" }], [])).toEqual([]);
  expect(find([], [])).toEqual([]);
});
