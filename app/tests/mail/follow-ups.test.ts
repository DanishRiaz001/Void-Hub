import { expect, test } from "vitest";
import { prepareFollowUps, readInbox, sendNext } from "@/lib/mail";
import { followUpTimes } from "@/lib/sending-hours";
import { approve, newReply, rows } from "../db/helpers";
import { approved, blocked, company, day, hour, lead, makeDue, message, newScene, workingTime, type Scene } from "./scene";

const followUps = (contact: string) =>
  rows("select * from messages where contact_id = $1 and kind = 'outreach' and step > 1 order by step", [contact]);
const at = (time: number) => ({ now: () => new Date(workingTime.getTime() + time) });

async function firstSent(scene: Scene) {
  const buyer = await lead(scene);
  const id = await approved(scene, buyer.contact);
  expect((await sendNext(scene.workspace, scene.options)).outcome).toBe("sent");
  return { ...buyer, id };
}

test("after the first email, drafts for day 3 and day 7 wait for approval, and repeated runs add nothing", async () => {
  const scene = await newScene();
  const { contact } = await firstSent(scene);
  const runs = await Promise.all([prepareFollowUps(scene.workspace, scene.options), prepareFollowUps(scene.workspace, scene.options)]);
  expect(runs[0].created + runs[1].created).toBe(2);
  expect(await prepareFollowUps(scene.workspace, { ...scene.options, ...at(day) })).toEqual({ created: 0, dropped: 0, failed: 0 });
  const drafts = await followUps(contact);
  const [third, seventh] = followUpTimes(workingTime, "America/New_York");
  expect(drafts.map(({ step, status, subject, approved_by }) => ({ step, status, subject, approved_by }))).toEqual([
    { step: 2, status: "draft", subject: "Re: Hi", approved_by: null },
    { step: 3, status: "draft", subject: "Re: Hi", approved_by: null },
  ]);
  expect(drafts.map(({ send_after }) => send_after)).toEqual([third.sendAfter, seventh.sendAfter]);
  expect(third.sendAfter.getTime() - workingTime.getTime()).toBe(3 * day);
});

test("moving the clock: each follow-up leaves on its own day, in the same thread, and nothing comes after day 7", async () => {
  const scene = await newScene();
  const { contact, id } = await firstSent(scene);
  await prepareFollowUps(scene.workspace, scene.options);
  const [third, seventh] = await followUps(contact);
  for (const draft of [third, seventh]) await approve(draft.id as string, scene.user);

  expect((await sendNext(scene.workspace, { ...scene.options, ...at(2 * day) })).outcome).toBe("nothing");
  await makeDue(third.id as string);
  expect(await sendNext(scene.workspace, { ...scene.options, ...at(3 * day) })).toEqual({ outcome: "sent", messageId: third.id });
  expect((await sendNext(scene.workspace, { ...scene.options, ...at(3 * day) })).outcome).toBe("nothing");
  await makeDue(seventh.id as string);
  expect(await sendNext(scene.workspace, { ...scene.options, ...at(7 * day) })).toEqual({ outcome: "sent", messageId: seventh.id });

  const { thread_id, provider_id } = await message(id);
  expect(scene.box.sent.map(({ threadId }) => threadId)).toEqual([thread_id, thread_id, thread_id]);
  expect(scene.box.sent[1].thread?.inReplyTo).toBe(`<${provider_id}@fake.example>`);
  expect(scene.box.sent[2].mime).toMatch(/^In-Reply-To: </m);
  for (const { text } of scene.box.sent) expect(text).toContain("https://void-hub.example/stop/");
  await prepareFollowUps(scene.workspace, { ...scene.options, ...at(10 * day) });
  expect(await followUps(contact)).toHaveLength(2);
});

test("late runs: only day 7 is left on day 7, and nothing is made or sent after it", async () => {
  const scene = await newScene();
  const onSeventh = await firstSent(scene);
  expect((await prepareFollowUps(scene.workspace, { ...scene.options, ...at(7 * day) })).created).toBe(1);
  const [last] = await followUps(onSeventh.contact);
  expect(last.step).toBe(3);
  await approve(last.id as string, scene.user);
  await makeDue(last.id as string);
  expect((await sendNext(scene.workspace, { ...scene.options, ...at(8 * day) })).outcome).toBe("nothing");
  expect((await message(last.id as string)).status).toBe("cancelled");
  expect(scene.box.sent).toHaveLength(1);

  const other = await newScene();
  const { contact } = await firstSent(other);
  expect((await prepareFollowUps(other.workspace, { ...other.options, ...at(8 * day) })).created).toBe(0);
  expect(await followUps(contact)).toEqual([]);
});

test("a reply on day 2 cancels both follow-ups, and none are made again", async () => {
  const scene = await newScene();
  const { contact, id } = await firstSent(scene);
  await prepareFollowUps(scene.workspace, scene.options);
  scene.box.receive({
    from: "owner@test-inbox.example", threadId: (await message(id)).thread_id as string, text: "Not interested, thank you.",
    receivedAt: new Date(workingTime.getTime() + 2 * day),
  });
  const later = { ...scene.options, ...at(2 * day + hour) };
  expect(await readInbox(scene.workspace, later)).toMatchObject({ saved: 1, failed: 0 });
  expect((await followUps(contact)).map(({ status }) => status)).toEqual(["cancelled", "cancelled"]);
  expect((await prepareFollowUps(scene.workspace, later)).created).toBe(0);
});

test.each(["question", null])("a reply labelled %s before the drafts exist means no drafts", async (label) => {
  const scene = await newScene();
  const { contact } = await firstSent(scene);
  await newReply(scene.workspace, contact, label);
  expect((await prepareFollowUps(scene.workspace, scene.options)).created).toBe(0);
});

test("an automatic reply does not cancel follow-ups", async () => {
  const scene = await newScene();
  const { contact } = await firstSent(scene);
  await prepareFollowUps(scene.workspace, scene.options);
  await newReply(scene.workspace, contact, "auto_reply");
  expect((await followUps(contact)).map(({ status }) => status)).toEqual(["draft", "draft"]);
});

test("a blocked address gets no follow-ups", async () => {
  const scene = await newScene();
  const { contact, email, company: companyId } = await firstSent(scene);
  await prepareFollowUps(scene.workspace, scene.options);
  await rows("insert into suppressions (workspace_id, email) values ($1, $2)", [scene.workspace, email]);
  expect((await followUps(contact)).map(({ status }) => status)).toEqual(["cancelled", "cancelled"]);
  expect((await company(companyId)).status).toBe("stopped");
  expect(await blocked(scene.workspace)).toHaveLength(1);
  expect((await prepareFollowUps(scene.workspace, scene.options)).created).toBe(0);
});

test("a first email that went only to the test inbox gets no live follow-up", async () => {
  const scene = await newScene();
  const { contact } = await firstSent(scene);
  await prepareFollowUps(scene.workspace, scene.options);
  const [third] = await followUps(contact);
  await approve(third.id as string, scene.user);
  await makeDue(third.id as string);
  await rows("update workspaces set is_test = false, send_mode = 'live' where id = $1", [scene.workspace]);
  expect(await sendNext(scene.workspace, { ...scene.options, ...at(3 * day) })).toMatchObject({
    outcome: "failed", reason: expect.stringContaining("another sending mode"),
  });
  expect(scene.box.sent).toHaveLength(1);
});
