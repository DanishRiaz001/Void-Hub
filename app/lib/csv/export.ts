import { guardCell } from "./formula-guard";
import type { CompanyStatus } from "./status";

export type LeadToExport = {
  company: {
    name: string;
    domain: string;
    country: string | null;
    city: string | null;
    buyer_type: string | null;
    status: CompanyStatus;
    notes: string | null;
    created_at: string;
  };
  contact: {
    full_name: string | null;
    role: string | null;
    email: string | null;
    phone: string | null;
    social_url: string | null;
    source_url: string;
  } | null;
};

export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const lines = [headers, ...rows].map((cells) =>
    cells.map((cell) => `"${guardCell(String(cell ?? "")).replace(/"/g, '""')}"`).join(","),
  );
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function exportLeads(leads: LeadToExport[]): string {
  return toCsv(
    ["Company", "Website", "Contact name", "Role", "Email", "Phone", "Social link", "Country", "City", "Buyer type", "Status", "Source", "Notes", "Added"],
    leads.map(({ company, contact }) => [
      company.name, company.domain, contact?.full_name, contact?.role, contact?.email, contact?.phone, contact?.social_url,
      company.country, company.city, company.buyer_type, company.status, contact?.source_url, company.notes, company.created_at,
    ]),
  );
}
