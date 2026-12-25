import { after } from "next/server";
import { enqueueDue, work } from "@/lib/jobs";
import { connectedHandlers, jobHandlers } from "@/lib/jobs/register";
import { mayCallWorker } from "@/lib/jobs/secret";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

const noStore = { "Cache-Control": "no-store" };

// The answer comes at once, because Supabase Cron waits only a few seconds. The work goes on after it.
export async function POST(request: Request) {
  if (!mayCallWorker(request.headers.get("authorization"))) {
    return Response.json({ error: "Not allowed" }, { status: 401, headers: noStore });
  }
  const db = createAdminClient();
  try {
    const { added, notConnected } = await enqueueDue(db, connectedHandlers());
    after(async () => {
      try {
        const result = await work(db, { handlers: jobHandlers });
        if (result.failed > 0) console.error(`The worker finished with ${result.failed} failed jobs.`);
      } catch {
        console.error("The worker stopped early. The jobs that are left wait for the next call.");
      }
    });
    return Response.json({ started: true, added, notConnected }, { status: 202, headers: noStore });
  } catch {
    console.error("The worker could not plan the work.");
    return Response.json({ error: "The work could not be planned" }, { status: 500, headers: noStore });
  }
}
