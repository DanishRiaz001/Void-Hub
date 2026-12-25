import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TodayNumbers } from "./words";

export async function loadNumbers(supabase: SupabaseClient, workspaceId: string): Promise<TodayNumbers> {
  const { data, error } = await supabase.rpc("today_numbers", { p_workspace: workspaceId });
  if (error || !data) throw new Error("Could not count the work for today.");
  return data as TodayNumbers;
}
