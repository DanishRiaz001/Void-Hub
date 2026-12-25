"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { planProfiles } from "@/lib/find-profiles";
import { work } from "@/lib/jobs";
import { jobHandlers } from "@/lib/jobs/register";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireWorkspace } from "@/lib/workspace";

export type SocialState = { error?: string };

const notStarted = "This could not start. Wait a minute and try again.";

export async function findSocialPages(searchId: string): Promise<SocialState> {
  const { supabase, workspace } = await requireWorkspace();
  if (!z.uuid().safeParse(searchId).success) return { error: notStarted };
  const { data, error } = await supabase.from("searches").select("id").eq("workspace_id", workspace.id).eq("id", searchId).maybeSingle();
  if (error || !data) return { error: notStarted };

  try {
    await planProfiles(createAdminClient(), workspace.id, searchId);
  } catch {
    return { error: notStarted };
  }
  // Work starts at once and goes on after the answer. What is left over is done by the worker.
  after(async () => {
    try {
      await work(createAdminClient(), { handlers: jobHandlers, workspaceId: workspace.id, types: ["find_profiles", "read_website", "score_company"] });
    } catch {
      console.error("The work on social pages stopped early. The worker goes on with it.");
    }
  });
  revalidatePath("/find-buyers");
  return {};
}
