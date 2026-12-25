// @vitest-environment node
import { expect, test } from "vitest";
import {
  csvSource, isOldAppExport, matchProblem, oldAppSource, parseCsv, previewImport, suggestColumns,
  type ExistingLeads, type OwnerAnswers,
} from "@/lib/csv";

const nothingSaved: ExistingLeads = { domains: [], emails: [] };
const now = new Date("2026-06-01T00:00:00Z");

function preview(file: string, existing = nothingSaved, answers?: OwnerAnswers) {
  const parsed = parseCsv(file);
  if (!parsed.ok) throw new Error(parsed.problem);
  return previewImport(parsed.table, suggestColumns(parsed.table.headers), existing, { answers, now });
}

const oldHeader = "id,name,company,email,phone,country,market,website,instagram,type,source,status,priority,notes,added,updated";
const oldRow = (name: string, email: string, website: string, status: string, rest: Partial<Record<"country" | "source" | "notes" | "instagram", string>> = {}) =>
  `x,${name},${name} Shop,${email},+1 555 0100,${rest.country ?? "United States"},North America,${website},${rest.instagram ?? ""},Boutique,${rest.source ?? "LinkedIn"},${status},Hot,${rest.notes ?? ""},1735689600000,1735689600000`;
const oldFile = (...rows: string[]) => [oldHeader, ...rows].join("\r\n");

test("20 rows with 3 duplicates and 1 bad email give 16 saved and 4 explained", () => {
  const good = Array.from({ length: 16 }, (_, i) => `Shop ${i + 1},https://www.shop${i + 1}.example/,Person ${i + 1},person${i + 1}@shop${i + 1}.example`);
  const file = [
    "Company,Website,Contact name,Email",
    ...good,
    "Shop 1 again,shop1.example,Person 1,PERSON1@shop1.example",
    "Shop 2 again,http://shop2.example/contact,,",
    "Known shop,known.example,Kim Known,kim@known.example",
    "Bad shop,bad.example,Bo Bad,bo@bad",
  ].join("\n");
  const result = preview(file, { domains: ["known.example"], emails: ["kim@known.example"] });
  expect(result.toSave).toHaveLength(16);
  expect(result.skipped).toEqual([
    { row: 18, reason: "Duplicate: person1@shop1.example is also in row 2." },
    { row: 19, reason: "Duplicate: shop2.example is also in row 3, and this row has no new person." },
    { row: 20, reason: "Duplicate: kim@known.example is already in your leads." },
    { row: 21, reason: '"bo@bad" is not a correct email address. Correct it and import this row again.' },
  ]);
  expect(result.askOwner).toEqual([]);
});

test("a second person at the same company is kept and shares the company", () => {
  const { toSave, skipped } = preview(
    "Company,Website,Name,Email\nNorth,north.example,Ann,ann@north.example\nNorth,www.north.example,Ben,ben@north.example\nNorth,north.example,Cy,\nNorth,north.example,Cy,",
  );
  expect(toSave.map(({ contact }) => contact?.full_name)).toEqual(["Ann", "Ben", "Cy"]);
  expect(new Set(toSave.map(({ company }) => company)).size).toBe(1);
  expect(skipped.map(({ row }) => row)).toEqual([5]);
});

test("a saved company takes a new person, but not a row without a new email", () => {
  const { toSave, skipped } = preview(
    "Company,Website,Name,Email\nNorth,north.example,Ben,ben@north.example\nNorth,north.example,Cy,",
    { domains: ["north.example"], emails: ["ann@north.example"] },
  );
  expect(toSave).toMatchObject([{ company: { alreadySaved: true }, contact: { email: "ben@north.example" } }]);
  expect(skipped).toMatchObject([{ row: 3 }]);
});

test("a row without a website is listed for the owner and saved after an answer", () => {
  const file = "Company,Website,Name,Email\nNorth,,Ann,ann@gmail.com";
  expect(preview(file)).toMatchObject({ toSave: [], skipped: [], askOwner: [{ row: 2, question: "website", company: "North" }] });
  const answered = preview(file, nothingSaved, { 2: { website: "https://north.example" } });
  expect(answered).toMatchObject({ askOwner: [], toSave: [{ company: { domain: "north.example" }, contact: { email: "ann@gmail.com", source_url: csvSource } }] });
});

test("an old contact lands in the right places", () => {
  const { toSave } = preview(oldFile(oldRow("Ann", "Ann@North.example", "", "New", { instagram: "@north", notes: "Likes hoodies" })));
  expect(toSave).toEqual([
    {
      row: 2,
      company: {
        alreadySaved: false, name: "Ann Shop", domain: "north.example", country: "US", city: null, buyer_type: "Boutique", status: "new",
        notes: "Likes hoodies\nPriority: Hot\nMarket: North America\nSource: LinkedIn", created_at: "2025-01-01T00:00:00.000Z",
      },
      contact: {
        full_name: "Ann", role: null, email: "ann@north.example", phone: "+1 555 0100",
        social_url: "https://www.instagram.com/north", source_url: oldAppSource,
      },
    },
  ]);
});

test("a source that is a web address stays a link, and an unclear country is empty but kept in the notes", () => {
  const { toSave } = preview(oldFile(oldRow("Ann", "ann@north.example", "", "New", { source: "https://north.example/about", country: "Scandinavia" })));
  expect(toSave[0].contact?.source_url).toBe("https://north.example/about");
  expect(toSave[0].company.country).toBeNull();
  expect(toSave[0].company.notes).toContain("Country in the file: Scandinavia");
});

test("old statuses give the right result, blocks and questions", () => {
  const file = oldFile(
    oldRow("Sent", "a@sent.example", "sent.example", "Email Sent"),
    oldRow("Met", "a@met.example", "met.example", "Meeting Set"),
    oldRow("Closed", "a@closed.example", "closed.example", "Closed"),
    oldRow("Bounced", "a@bounced.example", "bounced.example", "Bounced"),
    oldRow("Stop", "a@stop.example", "stop.example", "Opt-Out"),
    oldRow("Odd", "a@odd.example", "odd.example", "Called twice"),
  );
  const result = preview(file);
  expect(result.toSave.map(({ company }) => [company.domain, company.status])).toEqual([
    ["sent.example", "contacted"], ["met.example", "replied"], ["bounced.example", "contacted"], ["stop.example", "stopped"],
  ]);
  expect(result.askOwner.map(({ row, question }) => [row, question])).toEqual([[4, "won_or_lost"], [7, "status"]]);
  expect(result.toBlock).toEqual([
    { email: "a@bounced.example", reason: "bounced" },
    { email: "a@stop.example", reason: "asked to stop" },
  ]);
  const answered = preview(file, nothingSaved, { 4: { status: "won" }, 6: { status: "new" }, 7: { status: "contacted" } });
  expect(answered.askOwner).toEqual([]);
  expect(answered.toSave.map(({ company }) => company.status)).toEqual(["contacted", "replied", "won", "contacted", "stopped", "contacted"]);
});

test("a stop is kept even when its row cannot be saved", () => {
  const { toBlock, toSave } = preview(
    oldFile(
      oldRow("New", "ann@gmail.com", "north.example", "New"),
      oldRow("Stop", "ann@gmail.com", "", "Opt-Out"),
      oldRow("Lost", "ben@gmail.com", "", "Opt-Out"),
    ),
  );
  expect(toBlock.map(({ email }) => email)).toEqual(["ann@gmail.com", "ben@gmail.com"]);
  expect(toSave.map(({ company }) => company.status)).toEqual(["stopped"]);
});

test("a company that was already written to never counts as new", () => {
  const inFile = preview(oldFile(
    oldRow("Ann", "ann@north.example", "north.example", "New"),
    oldRow("Ben", "ben@north.example", "north.example", "Closed"),
    oldRow("Cy", "cy@south.example", "south.example", "New"),
    oldRow("Cy", "cy@south.example", "south.example", "Email Sent"),
  ));
  expect(inFile.toSave.map(({ company }) => company.status)).toEqual(["replied", "contacted"]);

  const saved = preview(oldFile(oldRow("Ann", "ann@north.example", "north.example", "Email Sent"), oldRow("Bea", "bea@gmail.com", "", "Replied")), {
    domains: ["north.example"],
    emails: ["ann@north.example", "bea@gmail.com"],
  });
  expect(saved.toSave).toEqual([]);
  expect(saved.statusUpdates).toEqual([
    { by: "domain", value: "north.example", status: "contacted" },
    { by: "email", value: "ann@north.example", status: "contacted" },
    { by: "email", value: "bea@gmail.com", status: "replied" },
  ]);
});

test("a blocked email is not added again", () => {
  const { toSave, skipped } = preview("Website,Email\nnorth.example,ann@north.example", { ...nothingSaved, blockedEmails: ["ann@north.example"] });
  expect(toSave).toEqual([]);
  expect(skipped[0].reason).toContain("blocked list");
});

test("two different countries for one company leave the country empty", () => {
  const { toSave } = preview("Website,Email,Country\nnorth.example,a@north.example,US\nnorth.example,b@north.example,Germany\nnorth.example,c@north.example,US");
  expect(toSave[0].company.country).toBeNull();
});

test("a row with a stray comma is explained, not guessed", () => {
  const { toSave, skipped } = preview("Company,Email\nNorth, South,ann@north.example");
  expect(toSave).toEqual([]);
  expect(skipped[0].reason).toContain("comma");
});

test("columns are matched by their names", () => {
  expect(suggestColumns(["First Name", "Last Name", "Title", "Company Name", "E-mail", "Website", "Something"])).toEqual({
    name: 0, last_name: 1, role: 2, company: 3, email: 4, website: 5,
  });
  expect(matchProblem(suggestColumns(["Company", "Phone"]))).toContain("website or the email");
  expect(isOldAppExport(oldHeader.split(","))).toBe(true);
  expect(isOldAppExport(["Company", "Email"])).toBe(false);
});
