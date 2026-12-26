// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  buildSearchPhrases,
  cleanProduct,
  findCompanies,
  getSearchProvider,
  SearchError,
  type SearchProvider,
  type SearchResult,
} from "@/lib/search";
import { fakeKnownDomains } from "@/lib/search/fake";

const choices = { buyerType: "Clothing brands", country: "US", product: "Hoodies" };

const providerOf = (...answers: (SearchResult[] | Error)[]): SearchProvider => {
  let turn = 0;
  return {
    name: "test",
    async search() {
      const answer = answers[turn++] ?? [];
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
};
const result = (url: string): SearchResult => ({ title: url, url, description: "" });

afterEach(() => vi.unstubAllEnvs());

describe("the fake search", () => {
  test("10 results, 2 already known, give 8 new companies", async () => {
    vi.stubEnv("USE_FAKES", "true");
    const provider = getSearchProvider();
    expect(await provider.search({ phrase: "hoodies", country: "US" })).toHaveLength(10);

    const search = await findCompanies(provider, choices, fakeKnownDomains);
    expect(search.companies).toHaveLength(8);
    expect(search.counts.known).toBe(2);
    expect(search.problem).toBeNull();
    expect(new Set(search.companies.map(({ domain }) => domain)).size).toBe(8);
    for (const { domain } of search.companies) {
      expect(domain).toMatch(/^[a-z-]+\.example$/);
      expect(fakeKnownDomains).not.toContain(domain);
    }
  });
});

describe("choosing the provider", () => {
  test("no key gives a clear error and never the fake", () => {
    vi.stubEnv("USE_FAKES", "");
    vi.stubEnv("SERPER_API_KEY", " ");
    vi.stubEnv("BRAVE_API_KEY", "");
    expect(() => getSearchProvider()).toThrow(/BRAVE_API_KEY/);
  });

  test("USE_FAKES must be exactly true", () => {
    vi.stubEnv("USE_FAKES", "false");
    vi.stubEnv("SERPER_API_KEY", "");
    vi.stubEnv("BRAVE_API_KEY", "test-key");
    expect(getSearchProvider().name).toBe("brave");
    vi.stubEnv("SERPER_API_KEY", "test-key");
    expect(getSearchProvider().name).toBe("serper");
  });

  test("the live website refuses USE_FAKES", () => {
    vi.stubEnv("USE_FAKES", "true");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(() => getSearchProvider()).toThrow(/not allowed on the live website/);
  });
});

describe("findCompanies", () => {
  test("skips social networks, marketplaces, repeats and unreadable addresses", async () => {
    const provider = providerOf(
      [
        result("https://www.one.example/a"),
        result("https://shop.one.example/b"),
        result("https://www.instagram.com/one"),
        result("https://www.amazon.com/one"),
        result("http://127.0.0.1/"),
      ],
      [result("http://one.example/"), result("https://two.example/"), result("https://three.example/")],
    );
    const search = await findCompanies(provider, choices, ["https://www.Three.example/"]);
    expect(search.companies.map(({ domain }) => domain)).toEqual(["one.example", "two.example"]);
    expect(search.companies[0].sourceUrl).toBe("https://www.one.example/a");
    expect(search.counts).toEqual({ results: 8, repeated: 2, known: 1, skippedSites: 2, unreadable: 1 });
  });

  test("keeps what was found when a later phrase fails", async () => {
    const provider = providerOf([result("https://one.example/")], new SearchError("quota_used"));
    const search = await findCompanies(provider, choices, []);
    expect(search.companies).toHaveLength(1);
    expect(search.problem?.code).toBe("quota_used");
  });

  test("throws when nothing could be searched", async () => {
    await expect(findCompanies(providerOf(new SearchError("bad_key")), choices, [])).rejects.toThrow(/key/);
  });
});

const allBuyerTypes = ["Clothing brands", "Online stores", "Retail stores", "Print shops", "Motorcycle shops", "Uniform shops", "Medical suppliers"];

describe("buildSearchPhrases", () => {
  test.each([...allBuyerTypes, "surf shop", "constructor"])(
    "%s gives 3 to 5 different phrases with the product and country",
    (buyerType) => {
      const phrases = buildSearchPhrases({ buyerType, country: "us", product: "Heavy Hoodies" });
      expect(phrases.length).toBeGreaterThanOrEqual(3);
      expect(phrases.length).toBeLessThanOrEqual(5);
      expect(new Set(phrases).size).toBe(phrases.length);
      for (const phrase of phrases) {
        expect(phrase).toContain("heavy hoodies");
        expect(phrase).toMatch(/USA$/);
        expect(phrase).not.toMatch(/[{}]/);
      }
    },
  );

  test("every phrase looks for a business and not only for the product", () => {
    for (const buyerType of allBuyerTypes) {
      for (const phrase of buildSearchPhrases({ buyerType, country: "US", product: "velour tracksuit" })) {
        expect(phrase).toMatch(/"(our story|about us|contact us|visit our store|wholesale|wholesale inquiries|stockists|private label|become a (stockist|dealer)|get a quote|dealer inquiries|trade account|request a catalog)"|bulk order/);
      }
    }
  });

  test("retail store phrases look for a brick-and-mortar shop, not an online store", () => {
    const phrases = buildSearchPhrases({ buyerType: "Retail stores", country: "US", product: "tracksuit" });
    expect(phrases).toEqual([
      'independent retail store tracksuit "visit our store" USA',
      'boutique shop tracksuit "about us" USA',
      'independent retailer tracksuit "our story" USA',
      'small boutique tracksuit "contact us" USA',
    ]);
  });

  test("a small size adds a size qualifier right before the country, without breaking the search syntax", () => {
    const small = buildSearchPhrases({ buyerType: "Retail stores", country: "US", product: "tracksuit", size: "small" });
    const plain = buildSearchPhrases({ buyerType: "Retail stores", country: "US", product: "tracksuit" });
    expect(small).toHaveLength(plain.length);
    for (const [index, phrase] of small.entries()) {
      expect(phrase).toBe(plain[index].replace(/USA$/, "small business USA"));
      expect(phrase).toMatch(/USA$/);
      expect(phrase).not.toContain(" -");
      expect(phrase.length).toBeLessThan(400);
    }
  });

  test("'any' size and no size at all give the same, unqualified phrases", () => {
    const plain = buildSearchPhrases({ buyerType: "Online stores", country: "GB", product: "hoodie" });
    const any = buildSearchPhrases({ buyerType: "Online stores", country: "GB", product: "hoodie", size: "any" });
    expect(any).toEqual(plain);
    expect(plain.some((phrase) => phrase.includes("small business"))).toBe(false);
  });

  test("a typed product is cleaned like the rest", () => {
    expect(cleanProduct("  Velour   TRACKSUIT -site:x.example ")).toBe("velour tracksuit site x example");
    expect(cleanProduct("a".repeat(80))).toHaveLength(60);
    expect(() => cleanProduct('"" ::')).toThrow(/^Type a product name/);
  });

  test("removes search commands and keeps phrases within Brave's limits", () => {
    const phrases = buildSearchPhrases({
      buyerType: `shop ${"x".repeat(500)}`,
      country: "GB",
      product: '"hoodies" -cheap site:evil.example',
    });
    for (const phrase of phrases) {
      expect(phrase).not.toContain("site:");
      expect(phrase).not.toContain(" -");
      expect(phrase.length).toBeLessThan(400);
      expect(phrase).toMatch(/UK$/);
    }
  });

  test.each([
    { ...choices, buyerType: " " },
    { ...choices, product: '""' },
    { ...choices, country: "United States" },
    { ...choices, country: "ZZ1" },
  ])("refuses an incomplete choice: %o", (bad) => {
    expect(() => buildSearchPhrases(bad)).toThrow(/^Choose/);
  });
});

describe("a medical specialty", () => {
  const medical = { buyerType: "Medical suppliers", country: "US", product: "Surgical scissors" };

  test("with no specialty chosen, phrases are byte-identical to today's medical-supplier phrases", () => {
    const plain = buildSearchPhrases(medical);
    expect(buildSearchPhrases({ ...medical, specialty: undefined })).toEqual(plain);
    expect(buildSearchPhrases({ ...medical, specialty: "Any specialty" })).toEqual(plain);
    expect(buildSearchPhrases({ ...medical, specialty: "" })).toEqual(plain);
    expect(plain).toEqual([
      'medical supply company surgical scissors "about us" USA',
      'surgical scissors distributor "request a catalog" USA',
      'surgical and medical supplier surgical scissors "become a dealer" USA',
      'independent medical supplier surgical scissors own brand "contact us" USA',
    ]);
  });

  test("a real specialty is worked into every phrase", () => {
    const phrases = buildSearchPhrases({ ...medical, specialty: "Neurosurgeons" });
    expect(phrases.length).toBeGreaterThanOrEqual(3);
    for (const phrase of phrases) {
      expect(phrase).toContain("neurosurgeons");
      expect(phrase).toContain("surgical scissors");
      expect(phrase).toMatch(/USA$/);
      expect(phrase).not.toMatch(/[{}]/);
    }
    expect(phrases).not.toEqual(buildSearchPhrases(medical));
  });

  test("a specialty is only worked in for medical suppliers, not other buyer types", () => {
    const phrases = buildSearchPhrases({ buyerType: "Clothing brands", country: "US", product: "hoodie", specialty: "Neurosurgeons" });
    expect(phrases).toEqual(buildSearchPhrases({ buyerType: "Clothing brands", country: "US", product: "hoodie" }));
    for (const phrase of phrases) expect(phrase).not.toContain("neurosurgeon");
  });

  test("a specialty works together with the small-business size qualifier", () => {
    const phrases = buildSearchPhrases({ ...medical, specialty: "Spine surgeons", size: "small" });
    for (const phrase of phrases) {
      expect(phrase).toContain("spine surgeons");
      expect(phrase).toMatch(/small business USA$/);
    }
  });
});
