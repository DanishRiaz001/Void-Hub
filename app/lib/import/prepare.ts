import { z } from "zod";
import {
  type ColumnMatch, type CompanyStatus, type CsvTable, type ExistingLeads, type ImportPreview, type OwnerAnswers,
  importFields, isOldAppExport, matchProblem, parseCsv, previewImport, readStatus, strongerStatus, suggestColumns,
} from "@/lib/csv";
import type { CheckAnswer, PreviewResult } from "./types";

const maxColumns = 100;
const shownRows = 50;

const fieldKeys = importFields.map(({ key }) => key);
const matchShape = z.partialRecord(z.enum(fieldKeys), z.int().min(0));
const answersShape = z.record(
  z.string().regex(/^\d{1,7}$/),
  z.object({
    website: z.string().max(300).optional(),
    status: z.enum(["new", "contacted", "replied", "sample", "won", "lost", "stopped"]).optional(),
  }),
);

export type Existing = ExistingLeads & {
  statusByDomain: Map<string, CompanyStatus>;
  statusByEmail: Map<string, CompanyStatus>;
  waitingEmails: Set<string>;
};
export type Choices = { match: unknown; answers: unknown };
export type Prepared =
  | { ok: false; problem: string }
  | { ok: true; table: CsvTable; match: ColumnMatch; problem: string | null; warning: string | null; answers: OwnerAnswers };

export function prepareImport(file: Uint8Array, choices: Choices): Prepared {
  const parsed = parseCsv(file);
  if (!parsed.ok) return parsed;
  const { table } = parsed;
  if (table.headers.length > maxColumns) {
    return { ok: false, problem: `This file has ${table.headers.length} columns. The limit is ${maxColumns}. Delete the ones you do not need.` };
  }

  const suggested = suggestColumns(table.headers);
  const chosen = matchShape.safeParse(choices.match ?? suggested);
  const answers = answersShape.safeParse(choices.answers ?? {});
  const outside = chosen.success && Object.values(chosen.data).some((index) => index >= table.headers.length);
  if (!chosen.success || !answers.success || outside) {
    return { ok: false, problem: "Your choices do not fit this file. Choose the file again." };
  }

  const match: ColumnMatch = chosen.data;
  const noStatus = suggested.status !== undefined && match.status !== suggested.status;
  const problem =
    noStatus && isOldAppExport(table.headers)
      ? "This file comes from the old app. Choose its status column as Status, so nobody gets a first message twice."
      : matchProblem(match);
  return {
    ok: true,
    table,
    match,
    problem,
    warning: noStatus ? "This file has a status column that you did not choose. People you already wrote to may be saved as New." : null,
    answers: allowedAnswers(table, match, answers.data),
  };
}

// "Closed" means the old app already wrote to them, so the only answers are won or lost.
function allowedAnswers(table: CsvTable, match: ColumnMatch, answers: OwnerAnswers): OwnerAnswers {
  const statusByRow = new Map(table.rows.map(({ row, cells }) => [row, cells[match.status ?? -1] ?? ""]));
  return Object.fromEntries(
    Object.entries(answers).map(([row, answer]) => {
      const closed = readStatus(statusByRow.get(Number(row)) ?? "").question === "won_or_lost";
      const refused = closed && answer.status !== "won" && answer.status !== "lost";
      return [row, refused ? { website: answer.website } : answer];
    }),
  );
}

export function runPreview(prepared: Extract<Prepared, { ok: true }>, existing: ExistingLeads, now?: Date): ImportPreview {
  return previewImport(prepared.table, prepared.match, existing, { answers: prepared.answers, now });
}

export function toCheckAnswer(prepared: Prepared, preview: ImportPreview | null, existing: Existing | null): CheckAnswer {
  if (!prepared.ok) return prepared;
  const { table, match, problem, warning } = prepared;
  return {
    ok: true,
    columns: table.headers.map((name, index) => ({
      name: name.slice(0, 60),
      sample: (table.rows.find(({ cells }) => cells[index])?.cells[index] ?? "").slice(0, 30),
    })),
    match,
    problem,
    warning,
    preview: preview && existing && toPreviewResult(preview, existing),
  };
}

function toPreviewResult(preview: ImportPreview, existing: Existing): PreviewResult {
  const blocked = new Set(existing.blockedEmails);
  return {
    total: preview.toSave.length,
    rows: preview.toSave.slice(0, shownRows).map(({ row, company, contact }) => ({
      row,
      company: company.name,
      domain: company.domain,
      person: contact?.full_name ?? null,
      email: contact?.email ?? null,
      country: company.country,
      status: company.status,
      isNewCompany: !company.alreadySaved,
    })),
    skipped: preview.skipped,
    askOwner: preview.askOwner,
    toBlock: preview.toBlock.filter(({ email }) => !blocked.has(email)).length,
    toRaise: toPayload(preview).p_raises.filter(({ by, value, status }) => {
      const now = (by === "domain" ? existing.statusByDomain : existing.statusByEmail).get(value);
      return (now && strongerStatus(now, status) !== now) || (by === "email" && existing.waitingEmails.has(value));
    }).length,
  };
}

export function toPayload({ toSave, toBlock, statusUpdates }: ImportPreview) {
  const companies = [...new Set(toSave.map(({ company }) => company))];
  return {
    p_blocks: toBlock,
    p_companies: companies.map((company) => ({
      name: company.name,
      domain: company.domain,
      country: company.country,
      city: company.city,
      buyer_type: company.buyer_type,
      status: company.status,
      notes: company.notes,
      created_at: company.created_at,
    })),
    p_contacts: toSave.flatMap(({ company, contact }) => (contact ? [{ domain: company.domain, ...contact }] : [])),
    // Also the rows that look new, because a search or another person may have saved the same company or email.
    p_raises: [
      ...statusUpdates,
      ...toSave.flatMap(({ company: { domain, status }, contact }) =>
        status === "new"
          ? []
          : [
              { by: "domain" as const, value: domain, status },
              ...(contact?.email ? [{ by: "email" as const, value: contact.email, status }] : []),
            ],
      ),
    ],
  };
}
