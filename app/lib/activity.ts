import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export async function logActivity(entry: {
  workspaceId: string;
  companyId?: string;
  action: string;
  detail?: string;
}) {
  const { error } = await createAdminClient().from("activity").insert({
    workspace_id: entry.workspaceId,
    company_id: entry.companyId ?? null,
    action: entry.action,
    detail: entry.detail ?? null,
  });
  if (error) throw new Error("Could not save the history entry.");
}
