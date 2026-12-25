// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { strongerStatus, type CompanyStatus } from "@/lib/csv";
import { allPages } from "@/lib/import/all-pages";
import { prepareImport, runPreview, toCheckAnswer, toPayload, type Choices, type Existing } from "@/lib/import/prepare";

const nothing: Existing = { domains: [], emails: [], statusByDomain: new Map(), statusByEmail: new Map(), waitingEmails: new Set() };
const bytes = (text: string) => new TextEncoder().encode(text);
const none: Choices = { match: undefined, answers: undefined };

const oldHeader = "id,name,company,email,phone,country,market,website,instagram,type,source,status,priority,notes,added,updated";
const oldRow = (name: string, email: string, website: string, status: string) =>
  `x,${name},${name} Shop,${email},,United States,,${website},,Boutique,LinkedIn,${status},Hot,,1735689600000,1735689600000`;

function ready(file: string, choices = none) {
  const prepared = prepareImport(bytes(file), choices);
  if (!prepared.ok) throw new Error(prepared.problem);
  return prepared;
}

test("choices that do not fit the file are refused", () => {
  const file = "Company,Website\nNorth,north.example";
  for (const bad of [
    { match: { website: 2 }, answers: {} },
    { match: { website: -1 }, answers: {} },
    { match: { website: 1, workspace_id: 0 }, answers: {} },
    { match: "website", answers: {} },
    { match: undefined, answers: { 2: { status: "approved" } } },
    { match: undefined, answers: { "2; drop": { status: "won" } } },
    { match: undefined, answers: { 2: { website: "a".repeat(301) } } },
  ]) {
    expect(prepareImport(bytes(file), bad)).toMatchObject({ ok: false });
  }
  expect(prepareImport(bytes(file), none)).toMatchObject({ ok: true, match: { company: 0, website: 1 }, problem: null });
});

test("a file with far too many columns is refused", () => {
  expect(prepareImport(bytes(`${"a,".repeat(200)}\n1`), none)).toMatchObject({ ok: false });
});

test("the status of an old-app file cannot be left out", () => {
  const file = [oldHeader, oldRow("Ann", "ann@north.example", "north.example", "Email Sent")].join("\n");
  expect(ready(file).problem).toBeNull();
  expect(ready(file, { ...none, match: { website: 7, email: 3 } }).problem).toContain("old app");
  expect(ready(file, { ...none, match: { website: 7, email: 3, status: 12 } }).problem).toContain("old app");
  const other = ready("Website,Status\nnorth.example,contacted", { ...none, match: { website: 0 } });
  expect(other).toMatchObject({ problem: null });
  expect(other.warning).toContain("status column");
});

test("a closed buyer can only become won or lost", () => {
  const file = [oldHeader, oldRow("Ann", "ann@north.example", "north.example", "Closed"), oldRow("Bo", "bo@south.example", "south.example", "Closed")].join("\n");
  const preview = runPreview(ready(file, { ...none, answers: { 2: { status: "new" }, 3: { status: "won" } } }), nothing);
  expect(preview.askOwner).toMatchObject([{ row: 2, question: "won_or_lost" }]);
  expect(preview.toSave.map(({ company }) => [company.domain, company.status])).toEqual([["south.example", "won"]]);
});

test("a saved company is raised when another row in the file shows it was written to", () => {
  const file = [
    oldHeader,
    oldRow("Ann", "ann@gmail.com", "north.example", "New"),
    oldRow("Ann", "ann@gmail.com", "", "Email Sent"),
  ].join("\n");
  const payload = toPayload(runPreview(ready(file), { domains: ["north.example"], emails: [] }));
  expect(payload.p_raises).toContainEqual({ by: "domain", value: "north.example", status: "contacted" });
  expect(payload.p_companies).toMatchObject([{ domain: "north.example", status: "contacted" }]);
  expect(payload.p_contacts).toMatchObject([{ domain: "north.example", email: "ann@gmail.com" }]);
});

test("people at one company share one company row", () => {
  const payload = toPayload(runPreview(ready("Website,Email\nnorth.example,a@north.example\nshop.north.example,b@north.example"), nothing));
  expect(payload.p_companies).toHaveLength(1);
  expect(payload.p_contacts).toHaveLength(2);
});

test("the preview shows 50 rows, counts all of them and leaves out emails that are already blocked", () => {
  const rows = Array.from({ length: 60 }, (_, i) => `shop${i}.example,a@shop${i}.example,${i < 2 ? "Opt-Out" : "new"}`);
  const prepared = ready(["Website,Email,Status", ...rows].join("\n"));
  const existing = { ...nothing, blockedEmails: ["a@shop0.example"] };
  const answer = toCheckAnswer(prepared, runPreview(prepared, existing), existing);
  expect(answer).toMatchObject({ ok: true, preview: { total: 59, toBlock: 1 } });
  expect(answer.ok && answer.preview?.rows).toHaveLength(50);
});

test("a change is announced only when it really changes something", () => {
  const prepared = ready([oldHeader, oldRow("Ann", "ann@north.example", "north.example", "Email Sent")].join("\n"));
  const count = (status: CompanyStatus, waiting: string[] = []) => {
    const existing: Existing = {
      domains: ["north.example"], emails: ["ann@north.example"], waitingEmails: new Set(waiting),
      statusByDomain: new Map([["north.example", status]]), statusByEmail: new Map([["ann@north.example", status]]),
    };
    const answer = toCheckAnswer(prepared, runPreview(prepared, existing), existing);
    return answer.ok && answer.preview!.toRaise > 0;
  };
  expect(count("new")).toBe(true);
  expect(count("contacted")).toBe(false);
  expect(count("won")).toBe(false);
  expect(count("contacted", ["ann@north.example"])).toBe(true);
});

test("reads every page, also when a page is smaller than asked for", async () => {
  const all = Array.from({ length: 2500 }, (_, i) => ({ id: String(i).padStart(5, "0") }));
  for (const size of [1000, 700, 2500]) {
    const read = async (after: string | null) => all.filter(({ id }) => after === null || id > after).slice(0, size);
    expect(await allPages("id", read)).toEqual(all);
  }
});

test("the database ranks statuses in the same order as the preview", () => {
  const folder = "supabase/migrations";
  const file = readdirSync(folder).sort().findLast((name) => readFileSync(`${folder}/${name}`, "utf8").includes("function import_leads("))!;
  const list = /v_order constant text\[\] := array\[(.+)\]/.exec(readFileSync(`${folder}/${file}`, "utf8"))![1];
  const order = list.replaceAll("'", "").split(",") as CompanyStatus[];
  expect(order).toHaveLength(7);
  order.forEach((low, i) => order.slice(i).forEach((high) => expect(strongerStatus(low, high)).toBe(high)));
});
