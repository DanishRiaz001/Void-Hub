import "server-only";
import { checkDraftJob } from "@/lib/drafts/check-draft";
import { writeDraftJob } from "@/lib/drafts/write-draft";
import { readWebsiteJob } from "@/lib/find-buyers/read-website";
import { runSearchJob } from "@/lib/find-buyers/run-search";
import { scoreCompanyJob } from "@/lib/find-buyers/score-company";
import { findProfilesJob } from "@/lib/find-profiles/find-profiles";
import { scoutJob } from "@/lib/scout/scout";
import { mailboxIsSetUp, prepareFollowUpsJob, readInboxJob, sendMessagesJob } from "./mail";
import type { JobHandlers } from "./types";

/**
 * Every kind of work the worker can do. Work that is missing here is never added to the queue,
 * and the worker names it as "not connected" in its answer.
 * Still to connect: remind_orders (deposits and deliveries, 08:30 every day). Nobody has built that work yet.
 */
export const jobHandlers: JobHandlers = {
  run_search: runSearchJob,
  read_website: readWebsiteJob,
  score_company: scoreCompanyJob,
  write_draft: writeDraftJob,
  send_messages: sendMessagesJob,
  read_inbox: readInboxJob,
  prepare_follow_ups: prepareFollowUpsJob,
  check_draft: checkDraftJob,
  find_profiles: findProfilesJob,
  scout: scoutJob,
};

/** Without a mailbox there is nothing to read, so the inbox is named as "not connected" instead of failing every 5 minutes. */
export function connectedHandlers(): JobHandlers {
  return mailboxIsSetUp() ? jobHandlers : { ...jobHandlers, read_inbox: undefined };
}
