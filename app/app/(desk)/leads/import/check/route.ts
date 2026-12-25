import { runPreview, toCheckAnswer } from "@/lib/import/prepare";
import { loadExisting } from "@/lib/import/records";
import { isFromThisSite, privateJson, readImport } from "@/lib/import/request";
import { requireWorkspace } from "@/lib/workspace";

export async function POST(request: Request) {
  if (!isFromThisSite(request)) return privateJson({ ok: false, problem: "Open the import page and try again." }, 403);
  const { supabase, workspace } = await requireWorkspace();
  const prepared = await readImport(request);
  if (!prepared.ok || prepared.problem) return privateJson(toCheckAnswer(prepared, null, null));
  const existing = await loadExisting(supabase, workspace.id);
  return privateJson(toCheckAnswer(prepared, runPreview(prepared, existing), existing));
}
