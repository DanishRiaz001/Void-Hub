import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, test } from "vitest";
import { cleanUp, newUser, newWorkspace, one, rows, server, visitor } from "../db/helpers";
import { enqueue, enqueueDue, JobInterrupted, JobProblem, plainError, retryFailedJob, work, type JobHandlers, type NewJob } from "@/lib/jobs";
import { claim, markDone } from "@/lib/jobs/queue";

let workspace: string;
beforeEach(async () => {
  workspace = await newWorkspace((await newUser()).id);
});
afterAll(cleanUp);

const draftJobs = (count: number): NewJob[] =>
  Array.from({ length: count }, (_, index) => ({ type: "write_draft", payload: { company_id: String(index) }, dedupe_key: `job-${index}` }));
const jobs = () => rows("select * from jobs where workspace_id = $1 order by id", [workspace]);
const run = (handlers: JobHandlers, more = {}) => work(server, { handlers, workspaceId: workspace, ...more });
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("the same key is added once, and a finished job starts again only when asked", async () => {
  expect(await enqueue(server, workspace, draftJobs(2))).toBe(2);
  expect(await enqueue(server, workspace, draftJobs(2))).toBe(0);
  await run({ write_draft: async () => {} });
  expect(await enqueue(server, workspace, draftJobs(2))).toBe(0);
  expect(await enqueue(server, workspace, draftJobs(2), ["done"])).toBe(2);
});

test("two workers at once do each job once", async () => {
  await enqueue(server, workspace, draftJobs(30));
  const done: string[] = [];
  const write_draft: JobHandlers["write_draft"] = async (job) => {
    await pause(15);
    done.push(job.payload.company_id);
  };
  const results = await Promise.all([run({ write_draft }), run({ write_draft }), run({ write_draft })]);
  expect(done).toHaveLength(30);
  expect(new Set(done).size).toBe(30);
  expect(results.reduce((sum, result) => sum + result.done, 0)).toBe(30);
  expect(results.filter((result) => result.done > 0).length).toBeGreaterThan(1);
});

test("stopping halfway loses nothing: the rest waits and is done by the next worker", async () => {
  await enqueue(server, workspace, draftJobs(6));
  const finished: string[] = [];
  const first = await run(
    { write_draft: async (job, { signal }) => {
      if (Number(job.payload.company_id) >= 2) {
        await new Promise((_, reject) => signal.addEventListener("abort", () => reject(new JobInterrupted())));
      }
      finished.push(job.payload.company_id);
    } },
    { budgetMs: 300, graceMs: 200, lanes: 2 },
  );
  expect(first).toEqual({ done: 2, retried: 0, failed: 0, interrupted: 2 });
  expect((await jobs()).filter(({ status, attempts }) => status === "waiting" && attempts === 0)).toHaveLength(4);
  await run({ write_draft: async (job) => void finished.push(job.payload.company_id) });
  expect(finished.sort()).toEqual(["0", "1", "2", "3", "4", "5"]);
  expect((await jobs()).every(({ status }) => status === "done")).toBe(true);
});

test("a handler that ignores the stop sign is cut off too", async () => {
  await enqueue(server, workspace, draftJobs(1));
  expect((await run({ write_draft: () => pause(1500).then(() => {}) }, { budgetMs: 50, graceMs: 100 })).interrupted).toBe(1);
  expect((await jobs())[0].status).toBe("waiting");
});

test("a crashed worker: after 15 minutes the job waits again, and the old worker can no longer change it", async () => {
  await enqueue(server, workspace, draftJobs(1));
  const [lost] = await claim(server, 1, { workspaceId: workspace });
  expect(await claim(server, 1, { workspaceId: workspace })).toHaveLength(0);
  await rows("update jobs set started_at = now() - interval '14 minutes' where id = $1", [lost.id]);
  expect(await claim(server, 1, { workspaceId: workspace })).toHaveLength(0);
  await rows("update jobs set started_at = now() - interval '16 minutes' where id = $1", [lost.id]);
  const [again] = await claim(server, 1, { workspaceId: workspace });
  expect(again.id).toBe(lost.id);
  await markDone(server, lost);
  expect((await jobs())[0].status).toBe("running");
  await markDone(server, again);
  expect((await jobs())[0].status).toBe("done");
});

test("sending that stopped halfway never goes back to waiting", async () => {
  await enqueue(server, workspace, [{ type: "send_messages", payload: {}, dedupe_key: "send_messages" }]);
  await claim(server, 1, { workspaceId: workspace });
  await rows("update jobs set started_at = now() - interval '16 minutes' where workspace_id = $1", [workspace]);
  expect(await claim(server, 1, { workspaceId: workspace })).toHaveLength(0);
  expect((await jobs())[0]).toMatchObject({ status: "failed" });
});

test("a failure is tried 3 more times with longer waits, and then it is failed", async () => {
  await enqueue(server, workspace, draftJobs(1));
  let tries = 0;
  const write_draft = async () => {
    tries++;
    throw new Error("secret detail about buyer@brand.example");
  };
  const waits: number[] = [];
  for (let round = 1; round <= 4; round++) {
    const before = Date.now();
    await run({ write_draft });
    await run({ write_draft });
    expect(tries).toBe(round);
    const [job] = await jobs();
    expect(job.status).toBe(round < 4 ? "waiting" : "failed");
    if (round < 4) waits.push(Math.round(((job.run_after as Date).getTime() - before) / 60_000));
    await rows("update jobs set run_after = now() where workspace_id = $1", [workspace]);
  }
  expect(waits).toEqual([1, 5, 15]);
  const [job] = await jobs();
  expect(job.last_error).not.toContain("buyer@");
  expect(await retryFailedJob(server, workspace, Number(job.id))).toBe(true);
  expect((await run({ write_draft: async () => {} })).done).toBe(1);
  expect((await jobs())[0].last_error).toBeNull();
});

test("a problem that only the owner can solve is not tried again", async () => {
  await enqueue(server, workspace, draftJobs(1));
  await run({ write_draft: async () => { throw new JobProblem("Add the key.", { retry: false, technical: "missing_key" }); } });
  const [job] = await jobs();
  expect(job.status).toBe("failed");
  expect(plainError(job.last_error as string)).toBe("Add the key.");
});

test("work without a handler fails out loud", async () => {
  await enqueue(server, workspace, [{ type: "remind_orders", payload: {}, dedupe_key: "r" }]);
  expect((await run({})).failed).toBe(1);
  expect((await jobs())[0].last_error).toContain("not connected");
});

test("one website is read by one worker at a time, also for two workspaces", async () => {
  const other = await newWorkspace((await newUser()).id);
  const site = `${randomUUID()}.example`;
  const read = (key: string): NewJob => ({ type: "read_website", payload: { search_id: null, company_id: key }, dedupe_key: key, site });
  await enqueue(server, workspace, [read("a"), read("b")]);
  await enqueue(server, other, [read("c")]);
  const [first, second] = await Promise.all([claim(server, 5, { workspaceId: workspace }), claim(server, 5, { workspaceId: other })]);
  const taken = [...first, ...second];
  expect(taken).toHaveLength(1);
  await markDone(server, taken[0]);
  expect([...(await claim(server, 5, { workspaceId: workspace })), ...(await claim(server, 5, { workspaceId: other }))]).toHaveLength(0);
  await rows("update jobs set finished_at = now() - interval '11 seconds' where id = $1", [taken[0].id]);
  expect([...(await claim(server, 5, { workspaceId: workspace })), ...(await claim(server, 5, { workspaceId: other }))]).toHaveLength(1);
});

test("the plan adds what is due once, and names what is not connected", async () => {
  const { id: search } = await one(
    "insert into searches (workspace_id, buyer_type, country, query, repeat_daily) values ($1, 'Clothing brands', 'US', 'x', true) returning id",
    [workspace],
  );
  const nothing = async () => {};
  const handlers: JobHandlers = { run_search: nothing, send_messages: nothing, read_inbox: nothing, prepare_follow_ups: nothing };
  const plan = (now: string) => enqueueDue(server, handlers, { now: new Date(now), workspaceId: workspace });

  expect(await plan("2026-12-24T04:01:00Z")).toEqual({ added: 4, notConnected: ["remind_orders"] });
  expect((await plan("2026-12-24T04:02:00Z")).added).toBe(0);
  await run(handlers);
  await rows("update searches set last_run_at = '2026-12-24T04:01:00Z' where id = $1", [search]);
  expect((await plan("2026-12-24T04:06:00Z")).added).toBe(2);
  await run(handlers);
  expect((await plan("2026-12-25T03:59:00Z")).added).toBe(3);
  await run(handlers);
  expect((await plan("2026-12-25T04:00:00Z")).added).toBe(3);
});

test("only the server may touch the queue functions", async () => {
  const signedIn = await (await newUser()).client();
  for (const client of [visitor(), signedIn]) {
    for (const [name, values] of [
      ["claim_jobs", { p_limit: 1 }],
      ["enqueue_jobs", { p_workspace: workspace, p_jobs: [] }],
      ["leads_to_write", { p_workspace: workspace }],
      ["enqueue_drafts", { p_workspace: workspace }],
      ["continue_search", { p_workspace: workspace, p_search: randomUUID() }],
      ["save_company_reading", { p_workspace: workspace, p_company: randomUUID(), p_facts: {} }],
    ] as const) {
      expect((await client.rpc(name, values)).error?.code, name).toBe("42501");
    }
  }
});
