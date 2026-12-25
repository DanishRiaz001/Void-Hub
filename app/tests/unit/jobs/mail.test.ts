// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { connectedHandlers } from "@/lib/jobs/register";
import { prepareFollowUpsJob, readInboxJob, sendMessagesJob } from "@/lib/jobs/mail";
import type { Job, JobContext } from "@/lib/jobs";

vi.mock("server-only", () => ({}));
const mail = vi.hoisted(() => ({ sendNext: vi.fn(), readInbox: vi.fn(), prepareFollowUps: vi.fn(), getMailbox: vi.fn() }));
vi.mock("@/lib/mail", () => ({ ...mail, MailRefusedError: class MailRefusedError extends Error {} }));

const job = { id: 1, workspace_id: "w", payload: {}, attempts: 1 } as unknown as Job<never>;
const context = { signal: new AbortController().signal, lastTry: false } as JobContext;
beforeEach(() => Object.values(mail).forEach((fake) => fake.mockReset()));

test("sending goes on to the next message after a failed one, and stops when nothing is left", async () => {
  for (const outcome of ["sent", "failed", "needs_check", "sent", "nothing"]) mail.sendNext.mockResolvedValueOnce({ outcome });
  await sendMessagesJob(job, context);
  expect(mail.sendNext).toHaveBeenCalledTimes(5);
  expect(mail.sendNext).toHaveBeenCalledWith("w");
});

test("a mailbox that is not ready is a problem, not a success", async () => {
  mail.sendNext.mockResolvedValue({ outcome: "not_ready", reason: "Missing setting: X" });
  await expect(sendMessagesJob(job, context)).rejects.toMatchObject({ name: "JobProblem", retry: false, technical: "Missing setting: X" });
});

test("no new message is taken after the stop sign", async () => {
  await sendMessagesJob(job, { ...context, signal: AbortSignal.abort() });
  expect(mail.sendNext).not.toHaveBeenCalled();
});

test("replies and follow-ups that failed are tried again", async () => {
  mail.readInbox.mockResolvedValue({ failed: 1 });
  await expect(readInboxJob(job, context)).rejects.toMatchObject({ retry: true });
  mail.readInbox.mockResolvedValue({ failed: 0 });
  await readInboxJob(job, context);
  mail.prepareFollowUps.mockResolvedValue({ created: 0, failed: 1 });
  await expect(prepareFollowUpsJob(job, context)).rejects.toMatchObject({ retry: true });
});

test("follow-ups go on until fewer than a full batch was written", async () => {
  mail.prepareFollowUps.mockResolvedValueOnce({ created: 20, failed: 0 }).mockResolvedValueOnce({ created: 3, failed: 0 });
  await prepareFollowUpsJob(job, context);
  expect(mail.prepareFollowUps).toHaveBeenCalledTimes(2);
});

test("without a mailbox the inbox is not connected; order reminders are not built yet", async () => {
  const { MailRefusedError } = await import("@/lib/mail");
  mail.getMailbox.mockImplementation(() => { throw new MailRefusedError("Missing setting: X"); });
  expect(connectedHandlers().read_inbox).toBeUndefined();
  mail.getMailbox.mockReturnValue({});
  expect(connectedHandlers().read_inbox).toBeDefined();
  expect(connectedHandlers().remind_orders).toBeUndefined();
});
