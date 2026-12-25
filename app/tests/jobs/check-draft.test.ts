import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { approve, asUser, cleanUp, newUser, newWorkspace, one, rows, server, type Row } from "../db/helpers";
import type { AiProvider } from "@/lib/ai";
import { fakeAiProvider } from "@/lib/ai/fake";
import { checkDraft } from "@/lib/drafts/check-draft";
import { enqueueDue, work } from "@/lib/jobs";
import { jobHandlers } from "@/lib/jobs/register";

let user: string;
let workspace: string;
let product: string;

const weak = "Hello Dana,\n\nWe make clothes.\n\nTest Sender";

async function lead() {
  const domain = `${randomUUID()}.example`;
  const company = await one(
    `insert into companies (workspace_id, name, domain, country, fit_score, what_they_sell, offer_product_id)
     values ($1, 'Made-up Brand', $2, 'US', 9, 'They sell heavyweight fleece hoodies under their own name.', $3) returning id`,
    [workspace, domain, product],
  );
  const contact = await one(
    "insert into contacts (workspace_id, company_id, full_name, email, source_url) values ($1, $2, 'Dana Sample', $3, 'https://x.example') returning id",
    [workspace, company.id, `buyer@${domain}`],
  );
  return { company: company.id as string, contact: contact.id as string };
}
async function draft(extra: Row = {}, contact?: string) {
  const { subject = "Hello", body = weak, step = 1, kind = "outreach" } = extra;
  return (await one(
    "insert into messages (workspace_id, contact_id, product_id, subject, body, step, kind) values ($1, $2, $3, $4, $5, $6, $7) returning id",
    [workspace, contact ?? (await lead()).contact, product, subject, body, step, kind],
  )).id as string;
}
const message = (id: string) => one("select * from messages where id = $1", [id]);
const jobs = () => rows("select * from jobs where workspace_id = $1 and type = 'check_draft' order by id", [workspace]);
const run = (types: ("check_draft" | "write_draft")[] = ["check_draft"]) => work(server, { handlers: jobHandlers, workspaceId: workspace, types });
const check = (id: string, ai: AiProvider = fakeAiProvider, mayImprove = true) => checkDraft(server, workspace, id, { ai, mayImprove });
/** Does something in the database while the AI is busy with this task. */
const during = (task: string, what: () => Promise<unknown>): AiProvider => {
  let first = true;
  return {
    async complete(request) {
      if (request.task === task && first) {
        first = false;
        await what();
      }
      return fakeAiProvider.complete(request);
    },
  };
};

beforeEach(async () => {
  user = (await newUser()).id;
  workspace = await newWorkspace(user);
  product = (await one("insert into products (workspace_id, name, category) values ($1, 'Heavyweight hoodie', 'clothing') returning id", [workspace])).id as string;
  await rows("insert into price_tiers values ($1, 50, 18)", [product]);
});
afterAll(cleanUp);

describe("planning", () => {
  test("a first message written by the worker is checked right after, and is still a draft", async () => {
    await lead();
    await rows("select enqueue_drafts($1)", [workspace]);
    await run(["write_draft", "check_draft"]);
    const [written] = await rows("select * from messages where workspace_id = $1", [workspace]);
    expect(written).toMatchObject({ status: "draft", approved_by: null, check_score: 10, check_tips: [], check_improved: false });
    expect(written.check_hash).toBe(written.text_hash);
    expect(written.checked_at).not.toBeNull();
    expect(await jobs()).toHaveLength(1);
  });

  test("a new follow-up is planned, an answer is not", async () => {
    const { contact } = await lead();
    const id = await draft({ step: 2, subject: "Re: Hello" }, contact);
    await draft({ kind: "reply" }, contact);
    expect((await jobs()).map(({ payload }) => payload)).toEqual([{ message_id: id }]);
  });

  test("the regular work finds drafts without a check, once for the same words", async () => {
    const id = await draft();
    await rows("delete from jobs where workspace_id = $1", [workspace]);
    await enqueueDue(server, {}, { workspaceId: workspace });
    await enqueueDue(server, {}, { workspaceId: workspace });
    expect(await jobs()).toHaveLength(1);
    await run();
    await enqueueDue(server, {}, { workspaceId: workspace });
    expect(await jobs()).toHaveLength(1);
    await rows("update messages set body = body || ' More.' where id = $1", [id]);
    await enqueueDue(server, {}, { workspaceId: workspace });
    expect(await jobs()).toHaveLength(2);
  });
});

describe("improving once", () => {
  test("a weak message that no person touched is written again, one time", async () => {
    const id = await draft();
    expect(await run()).toMatchObject({ done: 1, failed: 0, retried: 0 });
    const better = await message(id);
    expect(better).toMatchObject({ status: "draft", approved_by: null, check_score: 10, check_improved: true, touched_by_person: false });
    expect(better.body).toContain("heavyweight fleece hoodies");
    expect(better.check_hash).toBe(better.text_hash);
    expect(await rows("select detail from activity where workspace_id = $1 and action like 'Message improved%'", [workspace])).toEqual([{ detail: "First message" }]);

    await rows("update messages set body = $2 where id = $1", [id, weak]);
    expect(await check(id)).toBe("checked");
    expect(await message(id)).toMatchObject({ body: weak, check_score: 1 });
  });

  test("the job is safe to run twice, also at the same time", async () => {
    const id = await draft();
    const results = await Promise.all([check(id), check(id)]);
    expect(results.filter((result) => result === "improved")).toHaveLength(1);
    const saved = await message(id);
    expect(await check(id)).toBe("already_checked");
    expect(await message(id)).toEqual(saved);
  });

  test("a follow-up keeps its subject", async () => {
    const id = await draft({ step: 2, subject: "Re: Our first email" });
    expect(await check(id)).toBe("improved");
    expect(await message(id)).toMatchObject({ subject: "Re: Our first email", check_score: 10 });
  });

  test("the better one stays when the second version is not better, or cannot be written", async () => {
    const ids = [await draft(), await draft()];
    const same: AiProvider = {
      complete: async (request) => {
        const answer = await fakeAiProvider.complete(request);
        return request.task === "writeMessage" ? { ...(answer as object), body: "Too short." } : answer;
      },
    };
    const disliked: AiProvider = {
      complete: async (request) => {
        const answer = await fakeAiProvider.complete(request);
        return request.task === "checkMessage"
          ? Object.fromEntries(Object.keys(answer as object).map((key) => [key, "no"]))
          : answer;
      },
    };
    expect(await check(ids[0], same)).toBe("checked");
    expect(await message(ids[0])).toMatchObject({ body: weak, check_improved: false });
    const strong = "Hello Dana,\n\nYou sell fleece hoodies.\n\nTest Sender";
    await rows("update messages set body = $2 where id = $1", [ids[1], strong]);
    expect(await check(ids[1], disliked)).toBe("improved");
    expect((await message(ids[1])).check_score).toBeLessThan(7);
  });

  test("a missing price is for the owner, so nothing is written again", async () => {
    await rows("delete from price_tiers where product_id = $1", [product]);
    await lead();
    await rows("select enqueue_drafts($1)", [workspace]);
    await run(["write_draft"]);
    const [{ id, body }] = await rows("select id, body from messages where workspace_id = $1", [workspace]);
    await run();
    expect(await message(id as string)).toMatchObject({
      body, check_score: 4, check_improved: false, check_tips: ["Fill in [YOUR PRICE]. Only you know this value."],
    });
  });
});

describe("a person's words are never changed", () => {
  test("after an edit by the owner the message is scored but stays the same", async () => {
    const id = await draft();
    const mine = `${weak}\nMine.`;
    await asUser(user, (client) => client.query("update messages set body = $2 where id = $1", [id, mine]));
    await enqueueDue(server, {}, { workspaceId: workspace });
    await run();
    expect(await message(id)).toMatchObject({ body: mine, touched_by_person: true, check_improved: false, status: "draft" });
    expect((await message(id)).check_score).toBeLessThan(7);
  });

  test("the button only scores, and a message that was approved before is not rewritten either", async () => {
    const [byButton, tookBack] = [await draft(), await draft()];
    expect(await check(byButton, fakeAiProvider, false)).toBe("checked");
    expect(await message(byButton)).toMatchObject({ body: weak, check_improved: false });
    await approve(tookBack, user);
    await rows("update messages set status = 'draft' where id = $1", [tookBack]);
    expect(await check(tookBack)).toBe("checked");
    expect((await message(tookBack)).body).toBe(weak);
  });

  test("an edit while the AI is reading: nothing is saved over it", async () => {
    const id = await draft();
    const edit = () => asUser(user, (client) => client.query("update messages set body = 'My own words' where id = $1", [id]));
    expect(await check(id, during("checkMessage", edit))).toBe("changed");
    expect(await message(id)).toMatchObject({ body: "My own words", check_score: null, check_hash: null });
  });

  test("an edit or an approval while the AI is writing: the owner wins", async () => {
    const [edited, approved, undone] = [await draft(), await draft(), await draft()];
    const as = (sql: string, values: unknown[]) => asUser(user, (client) => client.query(sql, values));
    await check(edited, during("writeMessage", () => as("update messages set body = 'My own words' where id = $1", [edited])));
    expect(await message(edited)).toMatchObject({ body: "My own words", check_score: null });
    await check(approved, during("writeMessage", () => as("update messages set status = 'approved', approved_by = $2 where id = $1", [approved, user])));
    expect(await message(approved)).toMatchObject({ body: weak, status: "approved", approved_by: user, check_score: null });
    expect(await check(undone, during("writeMessage", async () => {
      await as("update messages set body = 'Mine' where id = $1", [undone]);
      await as("update messages set body = $2 where id = $1", [undone, weak]);
    }))).toBe("checked");
    expect(await message(undone)).toMatchObject({ body: weak, check_improved: false });
  });

  test("a message that is approved, skipped or gone is left alone", async () => {
    const [approved, skipped] = [await draft(), await draft()];
    await approve(approved, user);
    await rows("update messages set status = 'cancelled' where id = $1", [skipped]);
    for (const id of [approved, skipped, randomUUID()]) expect(await check(id)).toBe("not_a_draft");
    expect(await message(approved)).toMatchObject({ status: "approved", body: weak, check_score: null });
  });

  test("a message of another workspace is not found", async () => {
    const id = await draft();
    const other = await newWorkspace(user);
    expect(await checkDraft(server, other, id, { mayImprove: true, ai: fakeAiProvider })).toBe("not_a_draft");
    expect((await message(id)).check_score).toBeNull();
  });
});

describe("who may write the check", () => {
  test.each([
    "check_score = 10, check_hash = text_hash, checked_at = now()", "check_tips = array['Fine']", "check_improved = true",
  ])("the owner cannot set %s", async (change) => {
    const id = await draft();
    const before = await message(id);
    await expect(asUser(user, (client) => client.query(`update messages set ${change} where id = $1`, [id]))).rejects.toThrow("only the server checks messages");
    expect(await message(id)).toEqual(before);
  });

  test("the owner cannot add a message with a score, or say that no person touched it", async () => {
    const { contact } = await lead();
    const add = (columns: string, values: string) =>
      asUser(user, (client) => client.query(`insert into messages (workspace_id, contact_id, subject, body, ${columns}) values ($1, $2, 'Hi', 'Hi', ${values})`, [workspace, contact]));
    await expect(add("check_score, check_hash, checked_at", "10, 'x', now()")).rejects.toThrow("only the server checks messages");
    await add("touched_by_person", "false");
    const [mine] = await rows("select id, touched_by_person from messages where contact_id = $1", [contact]);
    expect(mine.touched_by_person).toBe(true);
    await asUser(user, (client) => client.query("update messages set touched_by_person = false where id = $1", [mine.id]));
    expect((await message(mine.id as string)).touched_by_person).toBe(true);
  });

  test("the owner cannot plan checks directly", async () => {
    await expect(asUser(user, (client) => client.query("select enqueue_checks($1)", [workspace]))).rejects.toThrow("permission denied");
  });
});
