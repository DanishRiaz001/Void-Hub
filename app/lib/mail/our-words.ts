import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addFooter } from "@/lib/stop-link";
import { stopLinks } from "./links";
import { must, type SentMessage } from "./records";

// The address of our own stop page has the word "stop" in it. Quoted without marks, it would read as the buyer's word.
export const withoutStopLinks = (text: string) => text.replace(/https?:\/\/[^\s<>]*\/stop\/v1\.[^\s<>]*/gi, "(our link)");

/** Our emails as they were sent, so that our own stop line is not read as the buyer's words. */
export async function ourWords(db: SupabaseClient, workspaceId: string, sent: SentMessage[]): Promise<string> {
  const workspace = must(
    await db.from("workspaces").select("sender_name, postal_address").eq("id", workspaceId).single(),
    "load the workspace",
  );
  return sent
    .map(({ id, body }) =>
      addFooter(body, {
        senderName: workspace.sender_name || "-",
        postalAddress: workspace.postal_address || "-",
        stopLink: stopLinks(id, workspaceId).page,
      }),
    )
    .join("\n");
}
