// @vitest-environment node
import { expect, test } from "vitest";
import {
  exportLeads, guardCell, oldAppSource, parseCsv, previewImport, suggestColumns, toCsv, unguardCell, type LeadToExport,
} from "@/lib/csv";

test.each(["=1+1", "+1 555 0100", "-5", "@SUM(A1)", "\t=1+1", "\r=1+1", "\n=1+1", " =1+1", "＝1+1", "'=1+1"])("guards %j and gives it back unchanged", (value) => {
  expect(guardCell(value)).toBe(`'${value}`);
  expect(unguardCell(guardCell(value))).toBe(value);
});

test.each(["Plain", "O'Neil", "'quoted'", "a=b", "10-12", "", "ann@north.example"])("leaves %j alone", (value) => {
  expect(guardCell(value)).toBe(value);
  expect(unguardCell(value)).toBe(value);
});

test("quotes every cell", () => {
  expect(toCsv(["A", "B"], [['say "hi", now', "=x"], [null, 5]])).toBe('\uFEFF"A","B"\r\n"say ""hi"", now","\'=x"\r\n"","5"\r\n');
});

test("exported leads come back unchanged", () => {
  const company = {
    name: "=North, \"Best\"", domain: "north.example", country: "US", city: "Austin", buyer_type: "Boutique",
    status: "contacted" as const, notes: "- first line\nsecond; line", created_at: "2025-01-01T00:00:00.000Z",
  };
  const contact = {
    full_name: "Zoë O'Neil", role: "@owner", email: "zoe@north.example", phone: "+1 555 0100",
    social_url: "https://www.instagram.com/north", source_url: oldAppSource,
  };
  const leads: LeadToExport[] = [
    { company, contact },
    { company, contact: { ...contact, full_name: "Bo", email: "bo@north.example", phone: "+44 20 7946 0000", source_url: "https://north.example/about" } },
    { company: { ...company, name: "South", domain: "south.example", country: null, notes: null }, contact: null },
  ];
  const parsed = parseCsv(new TextEncoder().encode(exportLeads(leads)));
  if (!parsed.ok) throw new Error(parsed.problem);
  const result = previewImport(parsed.table, suggestColumns(parsed.table.headers), { domains: [], emails: [] });
  expect(result.skipped).toEqual([]);
  expect(result.toSave.map(({ company, contact }) => ({ company, contact }))).toEqual(
    leads.map(({ company, contact }) => ({ company: { ...company, alreadySaved: false }, contact })),
  );
});
