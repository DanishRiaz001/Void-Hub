import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activity";
import { runPreview, toPayload } from "@/lib/import/prepare";
import { loadExisting } from "@/lib/import/records";
import { isFromThisSite, privateJson, readImport } from "@/lib/import/request";
import type { SaveAnswer, SavedCounts } from "@/lib/import/types";
import { requireWorkspace } from "@/lib/workspace";

export async function POST(request: Request) {
  const refuse = (problem: string, status = 200) => privateJson({ ok: false, problem } satisfies SaveAnswer, status);
  if (!isFromThisSite(request)) return refuse("Open the import page and try again.", 403);
  const { supabase, workspace } = await requireWorkspace();
  const prepared = await readImport(request);
  if (!prepared.ok) return refuse(prepared.problem);
  if (prepared.problem) return refuse(prepared.problem);

  const preview = runPreview(prepared, await loadExisting(supabase, workspace.id));
  const { data, error } = await supabase.rpc("import_leads", { p_workspace: workspace.id, ...toPayload(preview) });
  if (error) {
    console.error("The import was not saved:", error.code);
    return refuse("Nothing was saved. Wait a minute, then press Save again.");
  }

  const saved = data as SavedCounts;
  if (Object.values(saved).some((count) => count > 0)) {
    try {
      await logActivity({
        workspaceId: workspace.id,
        action: "Imported a file",
        detail: `New companies: ${saved.companies}. New people: ${saved.people}. Blocked emails: ${saved.blocked}. Skipped rows: ${preview.skipped.length}.`,
      });
    } catch {
      console.error("The import was saved, but its history entry was not.");
    }
  }
  revalidatePath("/", "layout");
  return privateJson({ ok: true, saved, skipped: preview.skipped, askOwner: preview.askOwner } satisfies SaveAnswer);
}
