import "server-only";
import { cache } from "react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type Workspace = {
  id: string;
  name: string;
  is_test: boolean;
  sender_name: string | null;
  postal_address: string | null;
  send_mode: "off" | "test" | "live";
  daily_cap: number;
};

// Row security limits this to workspaces the user belongs to. The real one comes before a test one.
export const requireWorkspace = cache(async () => {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspaces")
    .select("id, name, is_test, sender_name, postal_address, send_mode, daily_cap")
    .order("is_test")
    .order("created_at")
    .limit(1)
    .maybeSingle<Workspace>();
  if (error) throw new Error("Could not load the workspace.");
  if (!data) throw new Error("This user does not belong to a workspace.");
  return { user, supabase, workspace: data };
});
