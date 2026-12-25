// @vitest-environment node
import { expect, test } from "vitest";
import { parseCsv } from "@/lib/csv";

function table(file: string | Uint8Array) {
  const result = parseCsv(file);
  if (!result.ok) throw new Error(result.problem);
  return result.table;
}

function problem(file: string | Uint8Array, limits?: { maxBytes: number; maxRows: number }) {
  const result = parseCsv(file, limits);
  return result.ok ? null : result.problem;
}

test("reads a byte order mark, quotes, commas and line breaks inside a cell", () => {
  const file = '\uFEFFCompany,Notes\r\n"North, South","Says ""hello""\r\nand goodbye"\r\n\r\nEast,Plain\r\n';
  expect(table(file)).toEqual({
    headers: ["Company", "Notes"],
    rows: [
      { row: 2, cells: ["North, South", 'Says "hello"\nand goodbye'] },
      { row: 4, cells: ["East", "Plain"] },
    ],
  });
});

test.each([
  ["semicolons", "Company;Notes;City\nNorth;one, two, three, four;Oslo"],
  ["semicolons named by Excel", "sep=;\r\nCompany;Notes;City\r\nNorth;one, two, three, four;Oslo"],
  ["tabs", "Company\tNotes\tCity\nNorth\tone, two, three, four\tOslo"],
])("reads a file with %s", (_, file) => {
  expect(table(file)).toEqual({
    headers: ["Company", "Notes", "City"],
    rows: [{ row: 2, cells: ["North", "one, two, three, four", "Oslo"] }],
  });
});

test("reads files that Excel saved in older encodings", () => {
  const ansi = Uint8Array.from("Company\nCafé Ñandú", (letter) => letter.charCodeAt(0));
  expect(table(ansi).rows[0].cells).toEqual(["Café Ñandú"]);
  const wide = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Company\nCafé", "utf16le")]);
  expect(table(wide).rows[0].cells).toEqual(["Café"]);
});

test("explains why a file is refused", () => {
  expect(problem("")).toContain("empty");
  expect(problem("Company,Email\n")).toContain("no rows");
  expect(problem("North,jane@north.example\n")).toContain("column names");
  expect(problem('Company,Email\n"North,jane@north.example\n')).toContain("quotation mark");
  expect(problem(new Uint8Array([0x50, 0x4b, 3, 4]))).toContain("Excel");
});

test("holds the size and row limits exactly", () => {
  const file = "Company\nA\nB\n";
  expect(problem(file, { maxBytes: 12, maxRows: 2 })).toBeNull();
  expect(problem(file, { maxBytes: 11, maxRows: 2 })).toContain("too big");
  expect(problem(file, { maxBytes: 12, maxRows: 1 })).toContain("2 rows. The limit is 1");
});
