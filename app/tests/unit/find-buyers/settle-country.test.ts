import { expect, test } from "vitest";
import type { CountryRules } from "@/lib/find-buyers/choices";
import { settleCountry } from "@/lib/find-buyers/settle-country";

const rules: CountryRules = { US: "allowed", CA: "check", GB: "check", DE: "blocked", AT: "blocked" };
const settle = (aiCountry: string | null, searchedCountry: string | null, domain = "brand.example", phones: string[] = []) =>
  settleCountry({ aiCountry, searchedCountry, domain, phones, rules });

test("the United States is saved only when the AI, the search and every clue agree", () => {
  expect(settle("US", "US")).toBe("US");
  expect(settle("US", "US", "brand.com", ["503-555-0142", "tel:+15035550142"])).toBe("US");
  expect(settle("US", "US", "brand.co")).toBe("US");
});

test.each([
  ["the AI does not know", null, "US", "brand.com", []],
  ["another country was searched", "US", "GB", "brand.com", []],
  ["nothing was searched", "US", null, "brand.com", []],
  ["the ending is Canadian", "US", "US", "brand.ca", []],
  ["the ending is British", "US", "US", "brand.co.uk", []],
  ["the ending is European", "US", "US", "brand.eu", []],
  ["the phone is British", "US", "US", "brand.com", ["+44 20 7946 0000"]],
  ["the phone is from an unknown country", "US", "US", "brand.com", ["+998 71 000 0000"]],
  ["one of two phones is Dutch", "US", "US", "brand.com", ["+1 503 555 0142", "0031 20 555 0100"]],
] as [string, string | null, string | null, string, string[]][])("the country stays empty when %s", (_, ai, searched, domain, phones) => {
  expect(settle(ai, searched, domain, phones)).toBeNull();
});

test.each([
  ["the AI says so", "DE", "US", "brand.com", [], "DE"],
  ["the ending says so", "US", "US", "brand.de", [], "DE"],
  ["the ending says so and the AI does not know", null, "US", "brand.at", [], "AT"],
  ["the phone says so", "US", "US", "brand.com", ["tel:+49 30 555 0100"], "DE"],
  ["a phone with 00 says so", "GB", "GB", "brand.co.uk", ["0043 1 555 0100"], "AT"],
] as [string, string | null, string | null, string, string[], string][])("a blocked country wins when %s", (_, ai, searched, domain, phones, wanted) => {
  expect(settle(ai, searched, domain, phones)).toBe(wanted);
});

test("a country that waits for permission may be saved when nothing speaks against it", () => {
  expect(settle("CA", "US", "brand.ca", ["+1 416 555 0100"])).toBe("CA");
  expect(settle("GB", "GB", "brand.co.uk", ["+44 (0)20 7946 0000"])).toBe("GB");
});
