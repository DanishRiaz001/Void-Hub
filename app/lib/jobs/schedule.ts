import { enqueue, type NewJob } from "./queue";
import type { AdminClient, JobHandlers, JobType } from "./types";

const pakistanMs = 5 * 60 * 60 * 1000;
const dayMs = 24 * 60 * 60 * 1000;

/** The moment when it was last this hour in Pakistan, which has no summer time. */
export function lastTimeInPakistan(now: Date, hour: number, minute = 0): Date {
  const wall = now.getTime() + pakistanMs;
  const today = Math.floor(wall / dayMs) * dayMs + (hour * 60 + minute) * 60_000;
  return new Date((today <= wall ? today : today - dayMs) - pakistanMs);
}

export function pakistanDay(at: Date): string {
  return new Date(at.getTime() + pakistanMs).toISOString().slice(0, 10);
}

export function pakistanHour(at: Date): number {
  return new Date(at.getTime() + pakistanMs).getUTCHours();
}

/** Work that comes back every 5 minutes keeps one row, so a slow run is never started twice. */
export function regularJobs(sendMode: string): NewJob[] {
  const jobs: NewJob[] = [{ type: "read_inbox", payload: {}, dedupe_key: "read_inbox" }];
  if (sendMode !== "off") jobs.unshift({ type: "send_messages", payload: {}, dedupe_key: "send_messages" });
  return jobs;
}

export function dailyJobs(now: Date): NewJob[] {
  return [
    { type: "prepare_follow_ups", payload: {}, dedupe_key: `prepare_follow_ups:${pakistanDay(lastTimeInPakistan(now, 8))}` },
    { type: "remind_orders", payload: {}, dedupe_key: `remind_orders:${pakistanDay(lastTimeInPakistan(now, 8, 30))}` },
  ];
}

/** One look every hour, for workspaces that turned the scout on. */
export function scoutJobs(now: Date): NewJob[] {
  const hour = String(pakistanHour(now)).padStart(2, "0");
  return [{ type: "scout", payload: {}, dedupe_key: `scout:${pakistanDay(now)}T${hour}` }];
}

export type Enqueued = { added: number; notConnected: JobType[] };

export async function enqueueDue(
  db: AdminClient,
  handlers: JobHandlers,
  options: { now?: Date; workspaceId?: string } = {},
): Promise<Enqueued> {
  const now = options.now ?? new Date();
  const notConnected = new Set<JobType>();
  const connected = (jobs: NewJob[]) =>
    jobs.filter(({ type }) => {
      if (handlers[type]) return true;
      notConnected.add(type);
      return false;
    });

  let ask = db.from("workspaces").select("id, send_mode").order("id").limit(1000);
  if (options.workspaceId) ask = ask.eq("id", options.workspaceId);
  const { data: workspaces, error } = await ask.returns<{ id: string; send_mode: string }[]>();
  if (error) throw new Error("Could not load the workspaces.");

  let askScouts = db.from("scout_settings").select("workspace_id").eq("is_on", true).limit(1000);
  if (options.workspaceId) askScouts = askScouts.eq("workspace_id", options.workspaceId);
  const scouts = await askScouts.returns<{ workspace_id: string }[]>();
  if (scouts.error) throw new Error("Could not load the scouts.");
  const scoutIsOn = new Set(scouts.data.map(({ workspace_id }) => workspace_id));

  let added = 0;
  for (const { id, send_mode } of workspaces) {
    added += await enqueue(db, id, connected(regularJobs(send_mode)), ["done", "failed"]);
    added += await enqueue(db, id, connected(dailyJobs(now)));
    if (scoutIsOn.has(id)) added += await enqueue(db, id, connected(scoutJobs(now)));

    const searches = await db
      .from("searches")
      .select("id")
      .eq("workspace_id", id)
      .eq("repeat_daily", true)
      .or(`last_run_at.is.null,last_run_at.lt.${lastTimeInPakistan(now, 9).toISOString()}`);
    if (searches.error) throw new Error("Could not load the saved searches.");
    added += await enqueue(
      db,
      id,
      searches.data.map((search) => ({ type: "run_search", payload: { search_id: search.id }, dedupe_key: `run_search:${search.id}` })),
      ["done", "failed"],
    );

    const drafts = await db.rpc("enqueue_drafts", { p_workspace: id });
    if (drafts.error) throw new Error("Could not plan the first messages.");
    added += drafts.data as number;
  }

  let old = db
    .from("jobs")
    .delete()
    .eq("status", "done")
    .in("type", ["prepare_follow_ups", "remind_orders", "scout"])
    .lt("created_at", new Date(now.getTime() - 30 * dayMs).toISOString());
  if (options.workspaceId) old = old.eq("workspace_id", options.workspaceId);
  const cleaned = await old;
  if (cleaned.error) throw new Error("Could not clear old jobs.");
  return { added, notConnected: [...notConnected] };
}
