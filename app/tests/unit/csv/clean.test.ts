// @vitest-environment node
import { expect, test } from "vitest";
import { cleanDomain, cleanEmail, companyDomain, countryCode, readStatus, strongerStatus } from "@/lib/csv";
import { dateFrom, socialAddress, webAddress } from "@/lib/csv/clean";

test.each([
  ["https://www.North.example/shop?x=1#top", "north.example"],
  ["HTTP://north.example:8080", "north.example"],
  ["//www.north.example.", "north.example"],
  ["www.www.north.example", "north.example"],
  [" shop.north.example/ ", "north.example"],
  ["https://shop.north.co.uk/hoodies", "north.co.uk"],
  ["https://north.myshopify.com/", "north.myshopify.com"],
  ["münchen.example", "xn--mnchen-3ya.example"],
])("cleans the website %s", (website, domain) => {
  expect(cleanDomain(website)).toBe(domain);
  expect(domain).not.toMatch(/^(https?:|www\.)/);
});

test.each(["", "-", "none", "localhost", "127.0.0.1", "[::1]", "www.example", "jane@north.example", "a.example b.example", "ftp://north.example", "-north.example"])(
  "refuses %j as a website",
  (website) => expect(cleanDomain(website)).toBeNull(),
);

test("uses the email's domain only when it belongs to the company", () => {
  expect(companyDomain("", "jane@north.example")).toBe("north.example");
  expect(companyDomain("https://instagram.com/north", "jane@north.example")).toBe("north.example");
  for (const provider of ["gmail.com", "yahoo.co.uk", "hotmail.fr", "outlook.com", "gmx.de", "icloud.com"]) {
    expect(companyDomain("", `jane@${provider}`)).toBeNull();
  }
  expect(companyDomain("", "jane@mail.north.example")).toBe("north.example");
  expect(companyDomain("facebook.com/north", null)).toBeNull();
  for (const shared of ["m.facebook.com/north", "uk.linkedin.com/company/north", "sites.google.com/view/north", "north.etsy.com"]) {
    expect(companyDomain(shared, null)).toBeNull();
  }
  expect(companyDomain("gmail.com", null)).toBeNull();
});

test("emails become lower case and must be complete", () => {
  expect(cleanEmail(" Jane@North.Example ")).toBe("jane@north.example");
  for (const bad of ["jane@", "jane", "jane@north", "jane @north.example", "a@north.example, b@north.example"]) {
    expect(cleanEmail(bad)).toBeNull();
  }
});

test.each([
  ["United States", "US"], ["U.S.A.", "US"], ["us", "US"], ["UK", "GB"], ["England", "GB"], ["Deutschland", "DE"],
  ["Germany", "DE"], ["Österreich", "AT"], ["The Netherlands", "NL"], ["Czech Republic", "CZ"], ["Türkiye", "TR"],
  ["Sweden", "SE"], ["Canada", "CA"], ["Bosnia and Herzegovina", "BA"],
])("country %s is %s", (name, code) => expect(countryCode(name)).toBe(code));

test.each(["", "Scandinavia", "EU - DACH", "EU", "Georgia", "America", "XX", "Berlin", "constructor"])(
  "country %j is left empty",
  (name) => expect(countryCode(name)).toBeNull(),
);

test("old statuses follow the table in START_HERE", () => {
  const read = (text: string) => {
    const { status, question, blockReason } = readStatus(text);
    return [status, question, blockReason];
  };
  expect(read("New")).toEqual(["new", null, null]);
  expect(read("Email Sent")).toEqual(["contacted", null, null]);
  expect(read("Replied")).toEqual(["replied", null, null]);
  expect(read("Meeting Set")).toEqual(["replied", null, null]);
  expect(read("Closed")).toEqual(["replied", "won_or_lost", null]);
  expect(read("Bounced")).toEqual(["contacted", null, "bounced"]);
  expect(read("Opt-Out")).toEqual(["stopped", null, "asked to stop"]);
  expect(read("constructor")).toEqual(["contacted", "status", null]);
});

test("a status is only ever raised", () => {
  expect(strongerStatus("new", "contacted")).toBe("contacted");
  expect(strongerStatus("won", "contacted")).toBe("won");
  expect(strongerStatus("won", "stopped")).toBe("stopped");
});

test("reads old millisecond dates and refuses unlikely ones", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  expect(dateFrom("1735689600000", now)).toBe("2025-01-01T00:00:00.000Z");
  expect(dateFrom("2025-01-01T00:00:00.000Z", now)).toBe("2025-01-01T00:00:00.000Z");
  for (const bad of ["", "1.73569E+12", "1735689600", "9999999999999", "01/02/2025"]) expect(dateFrom(bad, now)).toBeNull();
});

test("only real web addresses are kept as links", () => {
  expect(webAddress("www.north.example/about")).toBe("https://www.north.example/about");
  for (const bad of ["LinkedIn", "javascript:alert(1)", "https://", "Trade Show"]) expect(webAddress(bad)).toBeNull();
  expect(socialAddress("@north.shop", true)).toBe("https://www.instagram.com/north.shop");
  expect(socialAddress("@north.shop", false)).toBeNull();
  expect(socialAddress("instagram.com/north", false)).toBe("https://instagram.com/north");
  expect(socialAddress("javascript:alert(1)", true)).toBeNull();
});
