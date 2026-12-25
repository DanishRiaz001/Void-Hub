import type { createAdminClient } from "@/lib/supabase/admin";

export type AdminClient = ReturnType<typeof createAdminClient>;

export type JobPayloads = {
  run_search: { search_id: string };
  read_website: { search_id: string | null; company_id: string };
  score_company: { search_id: string | null; company_id: string };
  write_draft: { company_id: string };
  send_messages: Record<string, never>;
  read_inbox: Record<string, never>;
  prepare_follow_ups: Record<string, never>;
  remind_orders: Record<string, never>;
  check_draft: { message_id: string };
  find_profiles: { search_id: string };
  scout: Record<string, never>;
};
export type JobType = keyof JobPayloads;

export type Job<T extends JobType = JobType> = {
  id: number;
  workspace_id: string;
  type: T;
  payload: JobPayloads[T];
  dedupe_key: string;
  attempts: number;
  claim_id: string;
};

export type JobContext = { db: AdminClient; signal: AbortSignal; lastTry: boolean };

/** A handler must be safe to run twice. It throws JobProblem when the owner can do something about it. */
export type JobHandler<T extends JobType> = (job: Job<T>, context: JobContext) => Promise<void>;
export type JobHandlers = { [T in JobType]?: JobHandler<T> };

/** The message is shown to the owner, so it must be plain and hold no personal data. */
export class JobProblem extends Error {
  readonly retry: boolean;
  readonly technical: string | null;

  constructor(message: string, details: { retry: boolean; technical?: string }) {
    super(message);
    this.name = "JobProblem";
    this.retry = details.retry;
    this.technical = details.technical ?? null;
  }
}

/** The work was cut off by the time limit. It goes back to waiting and does not count as a failure. */
export class JobInterrupted extends Error {
  constructor() {
    super("The time was up.");
    this.name = "JobInterrupted";
  }
}
