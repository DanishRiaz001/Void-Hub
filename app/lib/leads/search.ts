import { leadStatuses, type LeadStatus } from "@/components/ui/status-badge";

export type LeadFilter = { q: string; status: LeadStatus | null; page: number };

type Params = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export function readFilter(params: Params): LeadFilter {
  const page = Number(first(params.page));
  return {
    q: first(params.q).replace(/\p{Cc}+/gu, " ").trim().slice(0, 100),
    status: leadStatuses.find((status) => status === first(params.status)) ?? null,
    page: Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1,
  };
}

export function leadsHref({ q = "", status = null, page = 1 }: Partial<LeadFilter>): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  return params.size ? `/leads?${params}` : "/leads";
}

// A regular expression that matches the typed text and nothing else. "ilike" is not used because
// the database's web layer always reads * in it as "anything".
export const matchText = (q: string) => q.replace(/[\\.*+?^$(){}|[\]]/g, "\\$&");

// Inside or=(...) a value needs quotes, so that commas and brackets in it do not end the filter.
export const quoted = (value: string) => `"${value.replace(/[\\"]/g, "\\$&")}"`;
