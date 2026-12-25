import { enqueue } from "@/lib/jobs/queue";
import type { AdminClient } from "@/lib/jobs/types";

/** Starts the profile finder for one search. A run that is already waiting or busy is not started twice. */
export function planProfiles(db: AdminClient, workspaceId: string, searchId: string): Promise<number> {
  return enqueue(
    db,
    workspaceId,
    [{ type: "find_profiles", payload: { search_id: searchId }, dedupe_key: `find_profiles:${searchId}` }],
    ["done", "failed"],
  );
}
