"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { logActivity } from "@/lib/activity";
import { enqueue, work, type JobType } from "@/lib/jobs";
import { jobHandlers } from "@/lib/jobs/register";
import { scoutJobs } from "@/lib/jobs/schedule";
import { allowanceForm } from "@/lib/scout/forms";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireWorkspace } from "@/lib/workspace";
import { readForm, type FormState } from "@/lib/workspace-settings/forms";

const notSaved = "This was not saved. Wait a minute and try again.";
const scoutWork: JobType[] = ["scout", "run_search", "read_website", "score_company"];

async function change(values: { is_on?: boolean; daily_searches?: number }, action: string): Promise<string | null> {
  const { supabase, workspace } = await requireWorkspace();
  const { error } = await supabase
    .from("scout_settings")
    .upsert({ workspace_id: workspace.id, ...values }, { onConflict: "workspace_id" });
  if (error) return null;
  try {
    await logActivity({ workspaceId: workspace.id, action });
  } catch {
    console.error("The scout was changed, but the history could not be written.");
  }
  return workspace.id;
}

export async function turnScout(_previous: FormState, form: FormData): Promise<FormState> {
  const on = form.get("on") === "yes";
  const workspaceId = await change({ is_on: on }, on ? "Scout turned on" : "Scout turned off");
  if (!workspaceId) return { error: notSaved };
  if (!on) {
    refresh();
    return { done: "The scout is off. What it found stays here." };
  }
  try {
    const db = createAdminClient();
    await enqueue(db, workspaceId, scoutJobs(new Date()));
    after(async () => {
      try {
        await work(db, { handlers: jobHandlers, workspaceId, types: scoutWork });
      } catch {
        console.error("The first look of the scout stopped early. The worker goes on with it.");
      }
    });
  } catch {
    console.error("The first look of the scout could not be planned. The worker plans the next one.");
  }
  refresh();
  return { done: "The scout is on." };
}

export async function saveAllowance(_previous: FormState, form: FormData): Promise<FormState> {
  const read = readForm(allowanceForm, form);
  if (!read.ok) return read.state;
  const { daily_searches } = read.data;
  if (!(await change({ daily_searches }, `Scout allowance changed to ${daily_searches} searches a day`))) {
    return { error: notSaved, values: { daily_searches: String(daily_searches) } };
  }
  refresh();
  return { done: "Saved." };
}
