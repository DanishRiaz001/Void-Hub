import "server-only";
import { getMailbox, MailRefusedError, prepareFollowUps, readInbox, sendNext } from "@/lib/mail";
import { JobInterrupted, JobProblem, type JobHandler } from "./types";

const mostEmailsPerRun = 20;
const sendingMs = 120_000;
const followUpsAtOnce = 20;

export function mailboxIsSetUp(): boolean {
  try {
    getMailbox();
    return true;
  } catch (error) {
    if (error instanceof MailRefusedError) return false;
    throw error;
  }
}

/** Each message is claimed once by the database, so running this twice never sends twice. */
export const sendMessagesJob: JobHandler<"send_messages"> = async (job, { signal }) => {
  const endsAt = performance.now() + sendingMs;
  for (let count = 0; count < mostEmailsPerRun; count++) {
    if (signal.aborted || performance.now() > endsAt) return;
    const result = await sendNext(job.workspace_id);
    if (result.outcome === "nothing" || result.outcome === "off") return;
    if (result.outcome === "not_ready") {
      throw new JobProblem("Sending is on, but the mailbox is not ready. Open Settings and check the mailbox.", {
        retry: false,
        technical: result.reason,
      });
    }
  }
};

export const readInboxJob: JobHandler<"read_inbox"> = async (job) => {
  let failed: number;
  try {
    ({ failed } = await readInbox(job.workspace_id));
  } catch (error) {
    if (!(error instanceof MailRefusedError)) throw error;
    throw new JobProblem("The inbox could not be read. Open Settings and check the mailbox.", { retry: true, technical: error.message });
  }
  if (failed > 0) throw new JobProblem("Some replies could not be read or answered yet.", { retry: true, technical: `${failed} failed` });
};

export const prepareFollowUpsJob: JobHandler<"prepare_follow_ups"> = async (job, { signal }) => {
  for (;;) {
    if (signal.aborted) throw new JobInterrupted();
    const { created, failed } = await prepareFollowUps(job.workspace_id, { limit: followUpsAtOnce });
    if (failed > 0) throw new JobProblem("Some follow-ups could not be written yet.", { retry: true, technical: `${failed} failed` });
    if (created < followUpsAtOnce) return;
  }
};
