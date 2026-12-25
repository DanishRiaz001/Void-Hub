import { claim, hasDueJobs, markDone, markFailed, maxAttempts, release } from "./queue";
import { JobInterrupted, JobProblem, type AdminClient, type Job, type JobContext, type JobHandlers, type JobType } from "./types";

export type WorkOptions = {
  handlers: JobHandlers;
  workspaceId?: string;
  types?: JobType[];
  /** No new job starts after this time. */
  budgetMs?: number;
  /** After this extra time the running jobs are cut off and go back to waiting. */
  graceMs?: number;
  lanes?: number;
};
export type WorkResult = { done: number; retried: number; failed: number; interrupted: number };

// Routes and pages that work on jobs set maxDuration = 300, so 260 seconds leaves room to save.
export const normalBudget = { budgetMs: 200_000, graceMs: 60_000 };

const lookAgainMs = 2_000;

function cutOff(signal: AbortSignal): { promise: Promise<never>; stop: () => void } {
  let onAbort = () => {};
  const promise = new Promise<never>((_, reject) => {
    onAbort = () => reject(new JobInterrupted());
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  promise.catch(() => {});
  return { promise, stop: () => signal.removeEventListener("abort", onAbort) };
}

async function runOne(job: Job, handlers: JobHandlers, context: JobContext): Promise<keyof WorkResult> {
  const { db, signal } = context;
  const limit = cutOff(signal);
  try {
    const handler = handlers[job.type] as ((job: Job, context: JobContext) => Promise<void>) | undefined;
    if (!handler) throw new JobProblem("This kind of work is not connected yet.", { retry: false, technical: job.type });
    const work = handler(job, context);
    // Sending is never cut off: a message that is on its way must be finished and saved.
    await (job.type === "send_messages" ? work : Promise.race([work, limit.promise]));
    await markDone(db, job);
    return "done";
  } catch (error) {
    if (error instanceof JobInterrupted && job.type !== "send_messages") {
      await release(db, job);
      return "interrupted";
    }
    if (!(error instanceof JobProblem)) {
      console.error(`Job ${job.id} (${job.type}) stopped: ${error instanceof Error ? error.name : "unknown"}`);
    }
    return (await markFailed(db, job, error)) === "failed" ? "failed" : "retried";
  } finally {
    limit.stop();
  }
}

export async function work(db: AdminClient, options: WorkOptions): Promise<WorkResult> {
  const { handlers, workspaceId, types, lanes = 4 } = options;
  const only = { workspaceId, types };
  const budgetMs = options.budgetMs ?? normalBudget.budgetMs;
  const graceMs = options.graceMs ?? normalBudget.graceMs;
  const result: WorkResult = { done: 0, retried: 0, failed: 0, interrupted: 0 };
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), budgetMs + graceMs);
  const endsAt = performance.now() + budgetMs;
  const running = new Set<Promise<void>>();

  try {
    for (;;) {
      const free = lanes - running.size;
      const jobs = free > 0 && performance.now() < endsAt ? await claim(db, free, only) : [];
      for (const job of jobs) {
        const lane: Promise<void> = runOne(job, handlers, { db, signal: stop.signal, lastTry: job.attempts >= maxAttempts })
          .then((outcome) => void result[outcome]++)
          .catch(() => console.error(`Job ${job.id} (${job.type}): the result could not be saved.`))
          .finally(() => running.delete(lane));
        running.add(lane);
      }
      // A lane may have become free while the next job was being taken.
      if (jobs.length > 0 && running.size < lanes) continue;
      if (running.size === 0) {
        if (performance.now() + lookAgainMs >= endsAt || !(await hasDueJobs(db, only))) return result;
        await new Promise((resolve) => setTimeout(resolve, lookAgainMs));
        continue;
      }
      await Promise.race(running);
    }
  } finally {
    await Promise.all(running);
    clearTimeout(timer);
  }
}
