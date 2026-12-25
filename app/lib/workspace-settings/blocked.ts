import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { searchPattern } from "./forms";

export type BlockedEmail = { email: string; reason: string; created_at: string };
export type BlockedList = { rows: BlockedEmail[]; total: number; search: string };

const shown = 8;

export async function listBlocked(supabase: SupabaseClient, workspaceId: string, search = ""): Promise<BlockedList> {
  let query = supabase
    .from("suppressions")
    .select("email, reason, created_at", { count: "exact" })
    .eq("workspace_id", workspaceId);
  if (search) query = query.ilike("email", searchPattern(search));
  const { data, count, error } = await query.order("created_at", { ascending: false }).order("email").limit(shown);
  if (error || count === null) throw new Error("Could not load the blocked emails.");
  return { rows: data, total: count, search };
}
