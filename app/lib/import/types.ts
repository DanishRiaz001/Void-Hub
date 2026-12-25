import type { ColumnMatch } from "@/lib/csv/columns";
import type { OwnerQuestion, SkippedRow } from "@/lib/csv/preview";
import type { CompanyStatus } from "@/lib/csv/status";

export type PreviewRow = {
  row: number;
  company: string;
  domain: string;
  person: string | null;
  email: string | null;
  country: string | null;
  status: CompanyStatus;
  isNewCompany: boolean;
};
export type PreviewResult = {
  total: number;
  rows: PreviewRow[];
  skipped: SkippedRow[];
  askOwner: OwnerQuestion[];
  toBlock: number;
  toRaise: number;
};
export type CheckAnswer =
  | { ok: false; problem: string }
  | {
      ok: true;
      columns: { name: string; sample: string }[];
      match: ColumnMatch;
      problem: string | null;
      warning: string | null;
      preview: PreviewResult | null;
    };
export type SavedCounts = { companies: number; people: number; blocked: number; raised: number; cancelled: number };
export type SaveAnswer =
  | { ok: false; problem: string }
  | { ok: true; saved: SavedCounts; skipped: SkippedRow[]; askOwner: OwnerQuestion[] };
