import type { AdminClient, Job, JobPayloads, JobType } from "./types";
import { JobProblem } from "./types";

export const retryMinutes = [1, 5, 15] as const;
export const maxAttempts = retryMinutes.length + 1;

export type NewJob = { [T in JobType]: { type: T; payload: JobPayloads[T]; dedupe_key: string; site?: string } }[JobType];

const unknownProblem = "Something went wrong while the app was working.";

export async function enqueue(
  db: AdminClient,
  workspaceId: string,
  jobs: NewJob[],
  restart: ("done" | "failed")[] = [],
): Promise<number> {
  if (jobs.length === 0) return 0;
  const { data, error } = await db.rpc("enqueue_jobs", { p_workspace: workspaceId, p_jobs: jobs, p_restart: restart });
  if (error) throw new Error("Could not add the jobs.");
  return data as number;
}

export async function claim(
  db: AdminClient,
  limit: number,
  only: { workspaceId?: string; types?: JobType[] } = {},
): Promise<Job[]> {
  const { data, error } = await db.rpc("claim_jobs", {
    p_limit: limit,
    p_workspace: only.workspaceId ?? null,
    p_types: only.types ?? null,
  });
  if (error) throw new Error("Could not take the next jobs.");
  return data as Job[];
}

/** Jobs that are due but could not be taken, because another worker is reading the same website. */
export async function hasDueJobs(db: AdminClient, only: { workspaceId?: string; types?: JobType[] }): Promise<boolean> {
  let ask = db.from("jobs").select("id").eq("status", "waiting").lte("run_after", new Date().toISOString()).limit(1);
  if (only.workspaceId) ask = ask.eq("workspace_id", only.workspaceId);
  if (only.types) ask = ask.in("type", only.types);
  const { data, error } = await ask;
  if (error) throw new Error("Could not look for more jobs.");
  return data.length > 0;
}

// The claim number keeps a worker that was too slow from changing a job that another worker has taken over.
async function close(db: AdminClient, job: Job, change: Record<string, unknown>) {
  const { error } = await db
    .from("jobs")
    .update({ claim_id: null, finished_at: new Date().toISOString(), ...change })
    .eq("workspace_id", job.workspace_id)
    .eq("id", job.id)
    .eq("claim_id", job.claim_id);
  if (error) throw new Error("Could not save the result of a job.");
}

export const markDone = (db: AdminClient, job: Job) => close(db, job, { status: "done", last_error: null });

export const release = (db: AdminClient, job: Job) =>
  close(db, job, { status: "waiting", attempts: Math.max(job.attempts - 1, 0), run_after: new Date().toISOString() });

export async function markFailed(db: AdminClient, job: Job, problem: unknown): Promise<"failed" | "waiting"> {
  const known = problem instanceof JobProblem ? problem : null;
  const mayRetry = job.type !== "send_messages" && (known?.retry ?? true) && job.attempts < maxAttempts;
  const wait = retryMinutes[Math.min(job.attempts, retryMinutes.length) - 1] ?? retryMinutes[0];
  await close(db, job, {
    status: mayRetry ? "waiting" : "failed",
    last_error: [known?.message ?? unknownProblem, known?.technical].filter(Boolean).join("\n").slice(0, 1000),
    ...(mayRetry ? { run_after: new Date(Date.now() + wait * 60_000).toISOString() } : {}),
  });
  return mayRetry ? "waiting" : "failed";
}

/** Only the first line is written for the owner. The rest is technical. */
export const plainError = (lastError: string | null) => (lastError ?? unknownProblem).split("\n")[0];

/** For a "Try again" button next to a failed job. */
export async function retryFailedJob(db: AdminClient, workspaceId: string, jobId: number): Promise<boolean> {
  const { data, error } = await db
    .from("jobs")
    .update({ status: "waiting", attempts: 0, run_after: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .eq("id", jobId)
    .eq("status", "failed")
    .select("id");
  if (error) throw new Error("Could not start the job again.");
  return data.length > 0;
}
