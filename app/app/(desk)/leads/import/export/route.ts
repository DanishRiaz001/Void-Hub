import { exportWorkspace } from "@/lib/import/records";
import { requireWorkspace } from "@/lib/workspace";

export async function GET() {
  const { supabase, workspace } = await requireWorkspace();
  const csv = await exportWorkspace(supabase, workspace.id);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
