import { describe, expect, test } from "vitest";
import { companyChanges, contactChanges, contactForm, newLeadForm, permissionForm, readForm } from "@/lib/leads/forms";
import { leadsHref, matchText, quoted, readFilter } from "@/lib/leads/search";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const lead = { name: " Northline  Supply ", website: "https://www.Northline.example/shop?x=1", source_url: "https://northline.example/contact" };

describe("lead form", () => {
  test("cleans the values", () => {
    const { data } = readForm(newLeadForm, form({ ...lead, country: "US", email: " Dana@Northline.example ", social_url: "@northline", phone: "+1 555 0142" }));
    expect(data).toEqual({
      name: "Northline Supply", domain: "northline.example", country: "US", city: null, buyer_type: null, full_name: null, role: null,
      email: "dana@northline.example", phone: "+1 555 0142", social_url: "https://www.instagram.com/northline", source_url: lead.source_url,
    });
  });

  test("uses the domain of a company email when there is no website, but never a free mail provider", () => {
    expect(readForm(newLeadForm, form({ ...lead, website: "", email: "a@kerb.example" })).data?.domain).toBe("kerb.example");
    expect(readForm(newLeadForm, form({ ...lead, website: "", email: "a@gmail.com" })).state?.errors).toHaveProperty("website");
    expect(readForm(newLeadForm, form({ ...lead, website: "instagram.com/shop" })).state?.errors).toHaveProperty("website");
  });

  test("says what is wrong and keeps what was typed", () => {
    const typed = { name: "", website: "", source_url: " ", country: "XX", email: "nope", phone: "call me", social_url: "javascript:alert(1)" };
    const { state } = readForm(newLeadForm, form(typed));
    expect(Object.keys(state!.errors).sort()).toEqual(["country", "email", "name", "phone", "social_url", "source_url"]);
    expect(state!.values).toEqual(typed);
  });

  test("permission needs the tick and the note", () => {
    expect(Object.keys(readForm(permissionForm, form({})).state!.errors)).toEqual(["agreed", "permission_note"]);
    expect(readForm(permissionForm, form({ agreed: "on", permission_note: "Asked at the fair" })).data).toBeTruthy();
  });
});

describe("history of changes", () => {
  const before = readForm(contactForm, form({ full_name: "Dana Whitlock", phone: "+1 555 0142", source_url: "fair" })).data!;

  test("holds the old and the new phone number", () => {
    expect(contactChanges(before, { ...before, phone: "+1 555 0199" })).toEqual([
      { action: "Phone changed", detail: "Dana Whitlock. From +1 555 0142 to +1 555 0199" },
    ]);
    expect(contactChanges(before, { ...before, phone: null })[0].detail).toContain("to empty");
    expect(contactChanges(before, before)).toEqual([]);
  });

  test("writes countries as names", () => {
    const company = { name: "A", domain: "a.example", country: null, city: null, buyer_type: null, notes: null };
    expect(companyChanges(company, { ...company, country: "CA" })).toEqual([{ action: "Country changed", detail: "From empty to Canada" }]);
  });
});

describe("search", () => {
  test("reads the web address safely", () => {
    expect(readFilter({ q: ["  Dana\u0000 W ", "x"], status: "won", page: "3" })).toEqual({ q: "Dana  W", status: "won", page: 3 });
    expect(readFilter({ status: "all'; drop", page: "-1" })).toEqual({ q: "", status: null, page: 1 });
    expect(readFilter({ q: "a".repeat(500), page: "1.5" })).toMatchObject({ q: "a".repeat(100), page: 1 });
  });

  test("writes the web address", () => {
    expect(leadsHref({})).toBe("/leads");
    expect(leadsHref({ q: "a&b", status: "new", page: 2 })).toBe("/leads?q=a%26b&status=new&page=2");
  });

  test("escapes the text", () => {
    const text = String.raw`a.*(b)|"c\,{}[]^$?+`;
    expect(new RegExp(`^${matchText(text)}$`).test(text)).toBe(true);
    expect(new RegExp(matchText(".*")).test("anything")).toBe(false);
    expect(quoted(String.raw`a"b\c`)).toBe(String.raw`"a\"b\\c"`);
  });
});
