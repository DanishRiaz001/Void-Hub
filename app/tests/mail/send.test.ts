import { expect, test, vi } from "vitest";
import { holdUntilBuyersAreOpen, markStuckMessages, sendNext, sendTestEmail } from "@/lib/mail";
import { newMessage, rows } from "../db/helpers";
import { approved, company, day, hour, lead, message, newScene, testInbox, workingTime, type Scene } from "./scene";

async function sendAll(scene: Scene) {
  const outcomes: string[] = [];
  for (let turn = 0; turn < 20; turn++) {
    const { outcome } = await sendNext(scene.workspace, scene.options);
    if (outcome !== "sent") return [...outcomes, outcome];
    outcomes.push(outcome);
  }
  throw new Error("sending did not stop");
}

test("test mode: approve 3 and skip 1, exactly 3 arrive in the test inbox and none go to a buyer", async () => {
  const scene = await newScene();
  const leads = [await lead(scene), await lead(scene), await lead(scene), await lead(scene)];
  const ids = [];
  for (const { contact } of leads.slice(0, 3)) ids.push(await approved(scene, contact));
  const skipped = await newMessage(scene.workspace, leads[3].contact);
  await rows("update messages set status = 'cancelled' where id = $1", [skipped]);

  expect(await sendAll(scene)).toEqual(["sent", "sent", "sent", "nothing"]);
  expect(scene.box.sent.map(({ to }) => to)).toEqual([testInbox, testInbox, testInbox]);
  for (const { mime, text } of scene.box.sent) {
    for (const { email } of leads) expect(mime + text).not.toContain(email);
    expect(mime).not.toMatch(/^(cc|bcc|reply-to):/im);
    expect(mime).toMatch(/^List-Unsubscribe: <https:\/\/void-hub\.example\/api\/stop\/v1\.m\./m);
    expect(text).toContain("Test Sender\n1 Sample Street");
    expect(text).toContain("https://void-hub.example/stop/v1.m.");
  }
  for (const [index, id] of ids.entries()) {
    const saved = await message(id);
    expect(saved).toMatchObject({ status: "sent", sent_mode: "test", error: null });
    expect(saved.provider_id).toBeTruthy();
    expect(saved.thread_id).toBeTruthy();
    expect((await company(leads[index].company)).status).toBe("contacted");
  }
  expect((await message(skipped)).status).toBe("cancelled");
  const history = await rows("select action from activity where workspace_id = $1", [scene.workspace]);
  expect(history.map(({ action }) => action)).toEqual(Array(3).fill("First email sent"));
});

test("two senders running together still send exactly 3", async () => {
  const scene = await newScene();
  for (let count = 0; count < 3; count++) await approved(scene, (await lead(scene)).contact);
  const outcomes = (await Promise.all([sendAll(scene), sendAll(scene)])).flat();
  expect(outcomes.filter((outcome) => outcome === "sent")).toHaveLength(3);
  expect(scene.box.attempts).toBe(3);
  expect(new Set(scene.box.sent.map(({ text }) => text)).size).toBe(3);
});

test("live mode with the fake mailbox goes to the buyer", async () => {
  const scene = await newScene({ send_mode: "live" });
  const { contact, email } = await lead(scene);
  const id = await approved(scene, contact);
  expect(await sendAll(scene)).toEqual(["sent", "nothing"]);
  expect(scene.box.sent.map(({ to }) => to)).toEqual([email]);
  expect((await message(id)).sent_mode).toBe("live");
});

test("a timeout gives needs_check and no second email", async () => {
  const scene = await newScene();
  const { contact, company: companyId } = await lead(scene);
  const id = await approved(scene, contact);
  scene.box.problem = "timeout";
  expect((await sendNext(scene.workspace, scene.options)).outcome).toBe("needs_check");
  scene.box.problem = null;
  expect(await sendAll(scene)).toEqual(["nothing"]);
  expect(scene.box.attempts).toBe(1);
  expect((await message(id)).status).toBe("needs_check");
  expect((await company(companyId)).status).toBe("new");
});

test("a clear refusal gives failed and is not tried again", async () => {
  const scene = await newScene();
  const id = await approved(scene, (await lead(scene)).contact);
  scene.box.problem = "refuse";
  expect((await sendNext(scene.workspace, scene.options)).outcome).toBe("failed");
  expect(await sendAll(scene)).toEqual(["nothing"]);
  expect(await message(id)).toMatchObject({ status: "failed", error: "Gmail refused the email (400)." });
});

test.each([
  ["sending is switched off", "update workspaces set send_mode = 'off' where id = $1", "switched off"],
  ["the buyer says stop", "insert into suppressions (workspace_id, email) select $1::uuid, email from contacts where workspace_id = $1::uuid", "asked to stop"],
  ["the company is stopped", "update companies set status = 'stopped' where workspace_id = $1", "asked to stop"],
  ["the address changes", "update contacts set email = 'new-' || email where workspace_id = $1", "address changed"],
  ["the buyer replies", "insert into replies (workspace_id, contact_id, provider_id, body, label) select $1::uuid, id, 'x', 'x', 'question' from contacts where workspace_id = $1::uuid", "already replied"],
  ["the contact is deleted", "delete from contacts where workspace_id = $1", "no longer waiting"],
])("between claim and send, when %s, nothing is sent", async (_, change, reason) => {
  const scene = await newScene({ send_mode: "live" });
  await approved(scene, (await lead(scene)).contact);
  scene.box.beforeSend = async () => void (await rows(change, [scene.workspace]));
  const result = await sendNext(scene.workspace, scene.options);
  expect(result).toMatchObject({ outcome: "failed", reason: expect.stringContaining(reason) });
  expect(scene.box.attempts).toBe(0);
});

test("switching from live to test between claim and send protects the buyer", async () => {
  const scene = await newScene({ send_mode: "live" });
  await approved(scene, (await lead(scene)).contact);
  scene.box.beforeSend = async () => void (await rows("update workspaces set send_mode = 'test' where id = $1", [scene.workspace]));
  expect((await sendNext(scene.workspace, scene.options)).outcome).toBe("sent");
  expect(scene.box.sent.map(({ to }) => to)).toEqual([testInbox]);
});

test("nothing is claimed while sending is off, or without a test inbox, a stop link or a mailbox", async () => {
  const scene = await newScene();
  const id = await approved(scene, (await lead(scene)).contact);
  for (const [name, value] of [["TEST_INBOX", ""], ["TEST_INBOX", "a@b.example, c@d.example"], ["SITE_URL", ""], ["STOP_LINK_SECRET", ""]]) {
    vi.stubEnv(name, value);
    expect((await sendNext(scene.workspace, scene.options)).outcome).toBe("not_ready");
    vi.unstubAllEnvs();
  }
  const broken = { ...scene.box, transport: { ...scene.box.transport, check: async () => { throw new Error("no"); } } };
  expect((await sendNext(scene.workspace, { ...scene.options, mailbox: broken })).outcome).toBe("not_ready");
  await rows("update workspaces set send_mode = 'off' where id = $1", [scene.workspace]);
  expect((await sendNext(scene.workspace, scene.options)).outcome).toBe("off");
  expect(await message(id)).toMatchObject({ status: "approved", claimed_at: null });
  expect(scene.box.attempts).toBe(0);
});

test("a buyer whose office is closed waits with the approval kept, uses no daily place and does not block others", async () => {
  const scene = await newScene({ daily_cap: 1 });
  const closed = await lead(scene);
  await rows("update companies set city = 'Los Angeles' where id = $1", [closed.company]);
  const open = await lead(scene);
  const early = await approved(scene, closed.contact);
  const ready = await approved(scene, open.contact);
  expect(await sendAll(scene)).toEqual(["sent", "nothing"]);
  expect((await message(ready)).status).toBe("sent");
  const waiting = await message(early);
  expect(waiting).toMatchObject({ status: "approved", approved_by: scene.user, claimed_at: null });
  expect((waiting.send_after as Date).toISOString()).toBe(new Date(workingTime.getTime() + 2 * hour).toISOString());
});

test("at the weekend messages move to Monday morning, and a stopped colleague does not hold up the others", async () => {
  const scene = await newScene();
  const saturday = new Date(workingTime.getTime() + 4 * day);
  const first = await approved(scene, (await lead(scene)).contact);
  const stopped = await lead(scene);
  await approved(scene, stopped.contact);
  await rows("update companies set status = 'stopped' where id = $1", [stopped.company]);
  expect(await holdUntilBuyersAreOpen(scene.workspace, saturday)).toBe(1);
  const monday = new Date(saturday.getTime() + 2 * day - hour);
  expect((await message(first)).send_after).toEqual(monday);
  expect(await sendNext(scene.workspace, { ...scene.options, now: () => saturday })).toEqual({ outcome: "nothing" });
});

test("a message approved in the moment between the hours check and the claim is still not sent outside hours", async () => {
  const scene = await newScene();
  const id = await approved(scene, (await lead(scene)).contact);
  let calls = 0;
  const now = () => (++calls <= 2 ? workingTime : new Date(workingTime.getTime() + 12 * hour));
  expect(await sendNext(scene.workspace, { ...scene.options, now })).toMatchObject({ outcome: "failed" });
  expect((await message(id)).error).toContain("working hours");
  expect(scene.box.attempts).toBe(0);
});

test("a message stuck for 15 minutes becomes needs_check and is never sent again", async () => {
  const scene = await newScene();
  const stuck = await approved(scene, (await lead(scene)).contact);
  const recent = await approved(scene, (await lead(scene)).contact);
  await rows("update messages set status = 'sending', claimed_at = now() - case when id = $1 then interval '16 minutes' else interval '14 minutes' end where id = any($2::uuid[])", [stuck, [stuck, recent]]);
  expect(await markStuckMessages(scene.workspace)).toBe(1);
  expect((await message(stuck)).status).toBe("needs_check");
  expect((await message(recent)).status).toBe("sending");
  expect(await sendAll(scene)).toEqual(["nothing"]);
  expect(scene.box.attempts).toBe(0);
});

test("when the result cannot be saved, the email is not sent again", async () => {
  const scene = await newScene();
  const id = await approved(scene, (await lead(scene)).contact);
  const { transport } = scene.box;
  const mailbox = {
    ...scene.box,
    transport: {
      ...transport,
      send: async (email: Parameters<typeof transport.send>[0]) => {
        const sent = await transport.send(email);
        // A provider id with a zero byte cannot be stored, so every try to save fails.
        return { ...sent, messageId: "bad\0id" };
      },
    },
  };
  expect((await sendNext(scene.workspace, { ...scene.options, mailbox })).outcome).toBe("needs_check");
  expect((await message(id)).status).toBe("needs_check");
  expect(await sendAll(scene)).toEqual(["nothing"]);
  expect(scene.box.sent).toHaveLength(1);
});

test("the test email from Settings goes only to the test inbox", async () => {
  const scene = await newScene();
  expect(await sendTestEmail("Test Sender", scene.box)).toEqual({ outcome: "sent" });
  expect(scene.box.sent.map(({ to }) => to)).toEqual([testInbox]);
});
