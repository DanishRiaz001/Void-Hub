import Papa from "papaparse";
import { cleanEmail } from "./clean";
import { unguardCell } from "./formula-guard";

export type CsvRow = { row: number; cells: string[] };
export type CsvTable = { headers: string[]; rows: CsvRow[] };
export type ParseResult = { ok: true; table: CsvTable } | { ok: false; problem: string };
export type CsvLimits = { maxBytes: number; maxRows: number };

export const csvLimits: CsvLimits = { maxBytes: 5 * 1024 * 1024, maxRows: 5000 };

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function findDelimiter(text: string): string {
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const character of text) {
    if (character === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (character === "\n") break;
    else if (character in counts) counts[character]++;
  }
  return Object.keys(counts).reduce((best, next) => (counts[next] > counts[best] ? next : best));
}

export function parseCsv(file: string | Uint8Array, limits: CsvLimits = csvLimits): ParseResult {
  const refuse = (problem: string): ParseResult => ({ ok: false, problem });
  const size = typeof file === "string" ? new TextEncoder().encode(file).length : file.length;
  if (size > limits.maxBytes) {
    const megabytes = Math.floor((limits.maxBytes / 1024 / 1024) * 10) / 10;
    return refuse(`This file is too big. The limit is ${megabytes} MB. Split it into smaller files.`);
  }
  if (typeof file !== "string" && file[0] === 0x50 && file[1] === 0x4b) {
    return refuse("This is an Excel file. Open it, choose Save as, pick CSV, and try again.");
  }

  let text = (typeof file === "string" ? file : decode(file))
    .replace(/^\uFEFF/, "")
    .replace(/\0/g, "")
    .replace(/\r\n?/g, "\n");
  const chosen = /^"?sep=([,;\t])"?\n/i.exec(text);
  if (chosen) text = text.slice(chosen[0].length);

  const { data, errors } = Papa.parse<string[]>(text, {
    delimiter: chosen?.[1] ?? findDelimiter(text.trimStart()),
    newline: "\n",
  });
  const badQuote = errors.find((error) => error.type === "Quotes");
  if (badQuote) {
    return refuse(`Row ${(badQuote.row ?? 0) + 1} has a quotation mark that is not closed properly. Correct it and try again.`);
  }

  const filled = data
    .map((cells, index) => ({ row: index + 1, cells: cells.map((cell) => unguardCell(cell).trim()) }))
    .filter(({ cells }) => cells.some((cell) => cell !== ""));
  if (filled.length === 0) return refuse("This file is empty.");
  const [header, ...rows] = filled;
  if (header.cells.some((cell) => cleanEmail(cell))) {
    return refuse("The first row must hold the column names, such as Company, Website and Email.");
  }
  if (rows.length === 0) return refuse("This file has column names but no rows below them.");
  if (rows.length > limits.maxRows) {
    return refuse(`This file has ${rows.length} rows. The limit is ${limits.maxRows}. Split it into smaller files.`);
  }
  return { ok: true, table: { headers: header.cells, rows } };
}
