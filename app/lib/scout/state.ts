import type { SupabaseClient } from "@supabase/supabase-js";
import type { PastSearch } from "./gaps";

export const normalAllowance = 20;

export type ScoutResult = { at: string; did: string[]; problem: string | null };
export type ScoutSettings = {
  is_on: boolean;
  daily_searches: number;
  word_turn: number;
  phrase_turn: number;
  last_run_at: string | null;
  last_result: ScoutResult | null;
};
const neverTouched: ScoutSettings = {
  is_on: false,
  daily_searches: normalAllowance,
  word_turn: 0,
  phrase_turn: 0,
  last_run_at: null,
  last_result: null,
};

export async function loadSettings(db: SupabaseClient, workspaceId: string): Promise<ScoutSettings> {
  const { data, error } = await db
    .from("scout_settings")
    .select("is_on, daily_searches, word_turn, phrase_turn, last_run_at, last_result")
    .eq("workspace_id", workspaceId)
    .maybeSingle<ScoutSettings>();
  if (error) throw new Error("Could not load the scout.");
  return data ?? neverTouched;
}

export async function loadUsed(db: SupabaseClient, workspaceId: string, day: string): Promise<number> {
  const { data, error } = await db
    .from("scout_days")
    .select("used")
    .eq("workspace_id", workspaceId)
    .eq("day", day)
    .maybeSingle<{ used: number }>();
  if (error) throw new Error("Could not load the searches of today.");
  return data?.used ?? 0;
}

export async function loadPastSearches(db: SupabaseClient, workspaceId: string): Promise<PastSearch[]> {
  const { data, error } = await db.rpc("scout_searches", { p_workspace: workspaceId });
  if (error) throw new Error("Could not load the old searches.");
  return data as PastSearch[];
}
