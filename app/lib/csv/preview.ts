import { cleanDomain, cleanEmail, companyDomain, countryCode, dateFrom, isBlank, isSocialSite, socialAddress, webAddress } from "./clean";
import { type ColumnMatch, type ImportField, importFields, isOldAppExport, matchProblem } from "./columns";
import type { CsvTable } from "./parse";
import { type CompanyStatus, type ReadStatus, readStatus, strongerStatus } from "./status";

export type CompanyToSave = {
  alreadySaved: boolean;
  name: string;
  domain: string;
  country: string | null;
  city: string | null;
  buyer_type: string | null;
  status: CompanyStatus;
  notes: string | null;
  created_at: string | null;
};
export type ContactToSave = {
  full_name: string | null;
  role: string | null;
  email: string | null;
  phone: string | null;
  social_url: string | null;
  source_url: string;
};
export type RowToSave = { row: number; company: CompanyToSave; contact: ContactToSave | null };
export type SkippedRow = { row: number; reason: string };
export type OwnerQuestion = { row: number; question: "website" | "won_or_lost" | "status"; company: string; reason: string };
export type OwnerAnswers = Record<number, { website?: string; status?: CompanyStatus }>;
export type BlockedEmail = { email: string; reason: string };
export type StatusUpdate = { by: "domain" | "email"; value: string; status: CompanyStatus };
export type ExistingLeads = {
  domains: Iterable<string>;
  emails: Iterable<string>;
  blockedEmails?: Iterable<string>;
};
export type ImportPreview = {
  toSave: RowToSave[];
  skipped: SkippedRow[];
  askOwner: OwnerQuestion[];
  toBlock: BlockedEmail[];
  statusUpdates: StatusUpdate[];
};

export const oldAppSource = "Imported from the old app";
export const csvSource = "Imported from a CSV file";

type RowValues = Record<ImportField, string>;
type ReadRow = {
  row: number;
  value: RowValues;
  broken: boolean;
  email: string | null;
  badEmail: boolean;
  domain: string | null;
  status: ReadStatus;
};

const lowerSet = (values: Iterable<string> = []) => new Set([...values].map((value) => value.trim().toLowerCase()));

export function previewImport(
  table: CsvTable,
  match: ColumnMatch,
  existing: ExistingLeads,
  options: { answers?: OwnerAnswers; now?: Date } = {},
): ImportPreview {
  const problem = matchProblem(match);
  if (problem) throw new Error(problem);

  const now = options.now ?? new Date();
  const defaultSource = isOldAppExport(table.headers) ? oldAppSource : csvSource;
  const socialIsInstagram = /instagram/i.test(table.headers[match.social_url ?? -1] ?? "");
  const savedDomains = lowerSet(existing.domains);
  const savedEmails = lowerSet(existing.emails);
  const blockedEmails = lowerSet(existing.blockedEmails);

  const rows: ReadRow[] = table.rows.map(({ row, cells }) => {
    const answer = options.answers?.[row];
    const value = Object.fromEntries(
      importFields.map(({ key }) => [key, cells[match[key] ?? -1] ?? ""]),
    ) as RowValues;
    const emailText = isBlank(value.email) ? "" : value.email;
    const email = cleanEmail(emailText);
    const status = readStatus(value.status);
    return {
      row,
      value,
      broken: cells.slice(table.headers.length).some((cell) => cell !== ""),
      email,
      badEmail: emailText !== "" && !email,
      domain: companyDomain(answer?.website ?? value.website, email),
      status: status.question && answer?.status ? readStatus(answer.status) : status,
    };
  });

  const statusByDomain = new Map<string, CompanyStatus>();
  const statusByEmail = new Map<string, CompanyStatus>();
  const toBlock = new Map<string, BlockedEmail>();
  const raise = (map: Map<string, CompanyStatus>, key: string | null, status: CompanyStatus) => {
    if (key) map.set(key, strongerStatus(map.get(key) ?? "new", status));
  };
  for (const { broken, email, domain, status } of rows) {
    if (broken) continue;
    raise(statusByDomain, domain, status.status);
    raise(statusByEmail, email, status.status);
    if (email && status.blockReason && (!toBlock.has(email) || status.status === "stopped")) {
      toBlock.set(email, { email, reason: status.blockReason });
    }
  }

  const skipped: SkippedRow[] = [];
  const askOwner: OwnerQuestion[] = [];
  const kept: ReadRow[] = [];
  const rowByEmail = new Map<string, number>();
  const peopleByDomain = new Map<string, { row: number; names: Set<string> }>();

  for (const read of rows) {
    const { row, value, email, domain, status } = read;
    const skip = (reason: string) => skipped.push({ row, reason });
    const person = fullName(value).toLowerCase();
    const sameCompany = domain ? peopleByDomain.get(domain) : undefined;

    if (read.broken) {
      skip("This row has more cells than there are column names. Check for a comma inside a cell.");
      continue;
    }
    if (read.badEmail) {
      skip(`"${value.email}" is not a correct email address. Correct it and import this row again.`);
      continue;
    }
    if (email && blockedEmails.has(email)) {
      skip(`${email} is on your blocked list, so it was not added again.`);
      continue;
    }
    if (email && savedEmails.has(email)) {
      skip(`Duplicate: ${email} is already in your leads.`);
      continue;
    }
    if (email && rowByEmail.has(email)) {
      skip(`Duplicate: ${email} is also in row ${rowByEmail.get(email)}.`);
      continue;
    }
    if (!email && domain && savedDomains.has(domain)) {
      skip(`Duplicate: ${domain} is already in your leads, and this row has no new email address.`);
      continue;
    }
    if (!email && sameCompany && (!person || sameCompany.names.has(person))) {
      skip(`Duplicate: ${domain} is also in row ${sameCompany.row}, and this row has no new person.`);
      continue;
    }

    if (email) rowByEmail.set(email, row);
    const company = value.company || fullName(value) || email || `Row ${row}`;
    if (!domain) {
      askOwner.push({ row, question: "website", company, reason: "We could not find this company's own website. Add its website address." });
      continue;
    }
    const people = sameCompany ?? { row, names: new Set<string>() };
    if (person) people.names.add(person);
    peopleByDomain.set(domain, people);
    if (status.question === "won_or_lost") {
      askOwner.push({ row, question: "won_or_lost", company, reason: "The old app says Closed. Did you win or lose this buyer?" });
    } else if (status.question === "status") {
      askOwner.push({ row, question: "status", company, reason: `We do not know the status "${value.status}". Choose the right one, so nobody gets a first message twice.` });
    } else {
      kept.push(read);
    }
  }

  const companies = new Map<string, CompanyToSave>();
  const notes = new Map<string, Set<string>>();
  const unclearCountry = new Set<string>();
  const toSave = kept.map(({ row, value, email, domain }): RowToSave => {
    const key = domain!;
    const contact = readContact(value, email, defaultSource, socialIsInstagram);
    const country = countryCode(value.country);
    const added = dateFrom(value.added, now);
    let company = companies.get(key);
    if (!company) {
      company = {
        alreadySaved: savedDomains.has(key),
        name: value.company || key,
        domain: key,
        country,
        city: value.city || null,
        buyer_type: value.buyer_type || null,
        status: statusByDomain.get(key) ?? "new",
        notes: null,
        created_at: added,
      };
      companies.set(key, company);
      notes.set(key, new Set());
    }
    if (company.name === key && value.company) company.name = value.company;
    if (country && company.country && country !== company.country) unclearCountry.add(key);
    company.country = unclearCountry.has(key) ? null : (company.country ?? country);
    company.city ??= value.city || null;
    company.buyer_type ??= value.buyer_type || null;
    if (added && (!company.created_at || added < company.created_at)) company.created_at = added;
    if (email) company.status = strongerStatus(company.status, statusByEmail.get(email) ?? "new");

    const parts = notes.get(key)!;
    for (const part of noteParts(value, { country, contact, domain: key, socialIsInstagram })) parts.add(part);
    company.notes = [...parts].join("\n") || null;
    return { row, company, contact };
  });

  const statusUpdates: StatusUpdate[] = [];
  for (const [value, status] of statusByDomain) {
    if (status !== "new" && savedDomains.has(value)) statusUpdates.push({ by: "domain", value, status });
  }
  for (const [value, status] of statusByEmail) {
    if (status !== "new" && savedEmails.has(value)) statusUpdates.push({ by: "email", value, status });
  }
  return { toSave, skipped, askOwner, toBlock: [...toBlock.values()], statusUpdates };
}

function fullName(value: RowValues): string {
  return [value.name, value.last_name].filter(Boolean).join(" ");
}

function isOwnLabel(source: string): boolean {
  return source === oldAppSource || source === csvSource;
}

function socialText(value: RowValues): string {
  if (!isBlank(value.social_url)) return value.social_url;
  const domain = cleanDomain(value.website);
  return domain && isSocialSite(domain) ? value.website : "";
}

function readContact(
  value: RowValues,
  email: string | null,
  defaultSource: string,
  socialIsInstagram: boolean,
): ContactToSave | null {
  const contact = {
    full_name: fullName(value) || null,
    role: value.role || null,
    email,
    phone: isBlank(value.phone) ? null : value.phone,
    social_url: socialAddress(socialText(value), socialIsInstagram),
  };
  if (Object.values(contact).every((part) => part === null)) return null;
  return { ...contact, source_url: webAddress(value.source) ?? (isOwnLabel(value.source) ? value.source : defaultSource) };
}

function noteParts(
  value: RowValues,
  read: { country: string | null; contact: ContactToSave | null; domain: string; socialIsInstagram: boolean },
): string[] {
  const parts = [value.notes];
  const add = (label: string, text: string, used: boolean) => {
    if (!used && !isBlank(text)) parts.push(`${label}: ${text}`);
  };
  add("Priority", value.priority, false);
  add("Market", value.market, false);
  add("Source", value.source, isOwnLabel(value.source) || (read.contact !== null && webAddress(value.source) !== null));
  add("Country in the file", value.country, read.country !== null);
  add("Website in the file", value.website, cleanDomain(value.website) === read.domain || socialText(value) === value.website);
  add("Social link in the file", value.social_url, socialAddress(value.social_url, read.socialIsInstagram) !== null);
  return parts.filter(Boolean);
}
