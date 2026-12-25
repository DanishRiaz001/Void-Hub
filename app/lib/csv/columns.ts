export const importFields = [
  { key: "company", label: "Company", names: ["company", "company name", "business", "business name", "brand", "store", "store name", "shop", "organisation", "organization", "account name", "firma"] },
  { key: "website", label: "Website", names: ["website", "website url", "web site", "web", "url", "domain", "company website", "company domain", "homepage", "site", "webseite"] },
  { key: "name", label: "Contact name", names: ["contact name", "full name", "name", "contact", "person", "owner", "owner name", "buyer name", "contact person", "first name"] },
  { key: "last_name", label: "Last name", names: ["last name", "surname", "family name"] },
  { key: "role", label: "Role", names: ["role", "job title", "title", "position"] },
  { key: "email", label: "Email", names: ["email", "e mail", "email address", "e mail address", "mail", "work email", "business email", "contact email"] },
  { key: "phone", label: "Phone", names: ["phone", "phone number", "telephone", "tel", "mobile", "work phone", "company phone", "telefon"] },
  { key: "social_url", label: "Social link", names: ["social link", "social url", "social", "instagram", "instagram url", "instagram handle", "linkedin", "linkedin url", "person linkedin url", "facebook"] },
  { key: "country", label: "Country", names: ["country", "company country", "country code", "land"] },
  { key: "city", label: "City", names: ["city", "town", "company city", "location"] },
  { key: "buyer_type", label: "Buyer type", names: ["buyer type", "type", "category", "business type", "industry"] },
  { key: "status", label: "Status", names: ["status", "stage", "lead status"] },
  { key: "source", label: "Source", names: ["source", "source url", "found at", "lead source"] },
  { key: "priority", label: "Priority", names: ["priority"] },
  { key: "market", label: "Market", names: ["market", "region"] },
  { key: "notes", label: "Notes", names: ["notes", "note", "comments", "comment", "remarks"] },
  { key: "added", label: "Added", names: ["added", "created", "created at", "date added", "added on"] },
] as const;

export type ImportField = (typeof importFields)[number]["key"];
export type ColumnMatch = Partial<Record<ImportField, number>>;

function plainHeader(header: string): string {
  return header.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function suggestColumns(headers: string[]): ColumnMatch {
  const plain = headers.map(plainHeader);
  const match: ColumnMatch = {};
  for (const { key, names } of importFields) {
    const name = names.find((candidate) => plain.includes(candidate));
    if (name) match[key] = plain.indexOf(name);
  }
  return match;
}

export function matchProblem(match: ColumnMatch): string | null {
  return match.website === undefined && match.email === undefined
    ? "Choose the column that holds the website or the email address."
    : null;
}

const oldAppColumns = "id name company email phone country market website instagram type source status priority notes added updated".split(" ");

export function isOldAppExport(headers: string[]): boolean {
  const plain = headers.map(plainHeader);
  return oldAppColumns.every((column) => plain.includes(column));
}
