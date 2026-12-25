import { expect, test } from "vitest";
import { AiError, type AiProvider } from "@/lib/ai";
import { answerIdFor, prepareFollowUps, readInbox, sendNext } from "@/lib/mail";
import { approve, one, rows } from "../db/helpers";
import { approved, blocked, company, lead, makeDue, message, newScene, testInbox, workingTime, type Scene } from "./scene";

async function contacted(scene: Scene) {
  const buyer = await lead(scene);
  const id = await approved(scene, buyer.contact);
  expect((await sendNext(scene.workspace, scene.options)).outcome).toBe("sent");
  const threadId = (await message(id)).thread_id as string;
  return { ...buyer, id, threadId };
}
const repliesOf = (contact: string) => rows("select * from replies where contact_id = $1 order by received_at", [contact]);
const answersOf = (contact: string) => rows("select * from messages where contact_id = $1 and kind = 'reply'", [contact]);
const noAi: AiProvider = { complete: async () => { throw new AiError("provider_failed", "down", { retryable: true }); } };
const later = { now: () => new Date(workingTime.getTime() + 60_000) };

const samples = [
  { label: "interested", text: "This sounds good. Please send me a sample.", status: "replied", answers: 1, followUps: "cancelled" },
  { label: "question", text: "What is the price for 150?", status: "replied", answers: 1, followUps: "cancelled" },
  { label: "later", text: "Please write to me next season.", status: "replied", answers: 0, followUps: "cancelled" },
  { label: "not_interested", text: "Not interested, thank you.", status: "replied", answers: 0, followUps: "cancelled" },
  { label: "stop", text: "Please stop writing to me.", status: "stopped", answers: 0, followUps: "cancelled" },
  { label: "auto_reply", text: "I am out of office until Monday.", status: "contacted", answers: 0, followUps: "draft" },
];

test("six sample replies, one per label, land in the right place, and reading twice adds nothing", async () => {
  const scene = await newScene({ send_mode: "live" });
  const buyers = [];
  for (const sample of samples) buyers.push({ ...sample, ...(await contacted(scene)) });
  await prepareFollowUps(scene.workspace, scene.options);
  for (const { email, threadId, text } of buyers) {
    scene.box.receive({ from: email, threadId, subject: "Re: Hi", text, receivedAt: workingTime });
  }
  const options = { ...scene.options, ...later };
  expect(await readInbox(scene.workspace, options)).toEqual({
    saved: 6, unsorted: 0, sortedLater: 0, bounced: 0, ignored: 0, answersDrafted: 2, failed: 0,
  });
  expect(await readInbox(scene.workspace, options)).toMatchObject({ saved: 0, answersDrafted: 0, failed: 0 });

  for (const buyer of buyers) {
    const saved = await repliesOf(buyer.contact);
    expect(saved.map(({ label, body }) => ({ label, body }))).toEqual([{ label: buyer.label, body: buyer.text }]);
    expect(saved[0].summary).toBeTruthy();
    expect((await company(buyer.company)).status).toBe(buyer.status);
    const answers = await answersOf(buyer.contact);
    expect(answers).toHaveLength(buyer.answers);
    for (const answer of answers) expect(answer).toMatchObject({ status: "draft", subject: "Re: Hi", id: answerIdFor(saved[0].id as string) });
    const steps = await rows("select status from messages where contact_id = $1 and step > 1", [buyer.contact]);
    expect(steps.map(({ status }) => status)).toEqual([buyer.followUps, buyer.followUps]);
  }
  expect(await blocked(scene.workspace)).toEqual([{ email: buyers[4].email, reason: "asked to stop" }]);
});

test("two readers together save each email once and draft one answer", async () => {
  const scene = await newScene();
  const { contact, threadId } = await contacted(scene);
  scene.box.receive({ from: testInbox, threadId, text: "What is the price for 150?", receivedAt: workingTime });
  const options = { ...scene.options, ...later };
  await Promise.all([readInbox(scene.workspace, options), readInbox(scene.workspace, options)]);
  expect(await repliesOf(contact)).toHaveLength(1);
  expect(await answersOf(contact)).toHaveLength(1);
});

test("the thread wins over the address, then the address counts, and other mail is ignored", async () => {
  const scene = await newScene({ send_mode: "live" });
  const first = await contacted(scene);
  const second = await contacted(scene);
  scene.box.receive({ from: second.email, threadId: first.threadId, text: "What is the price?", receivedAt: workingTime });
  scene.box.receive({ from: second.email.toUpperCase(), text: "Which sizes?", receivedAt: workingTime });
  scene.box.receive({ from: "news@letter.example", text: "Interested in our news?", receivedAt: workingTime });
  scene.box.receive({ from: "sales@void-hub.example", threadId: first.threadId, text: "Our own words", receivedAt: workingTime });
  expect(await readInbox(scene.workspace, { ...scene.options, ...later })).toMatchObject({ saved: 2, ignored: 2, failed: 0 });
  expect((await repliesOf(first.contact)).map(({ body }) => body)).toEqual(["What is the price?"]);
  expect((await repliesOf(second.contact)).map(({ body }) => body)).toEqual(["Which sizes?"]);
});

test("our own quoted stop line is not a stop, and an answer goes back in the same thread", async () => {
  const scene = await newScene();
  const { contact, threadId } = await contacted(scene);
  scene.box.receive({
    from: testInbox, threadId, subject: "Re: Hi", receivedAt: workingTime,
    text: `What is the price for 150?\n\n${scene.box.sent[0].text}`,
  });
  await readInbox(scene.workspace, { ...scene.options, ...later });
  const [reply] = await repliesOf(contact);
  expect(reply.label).toBe("question");
  const [answer] = await answersOf(contact);
  const newer = new Date(workingTime.getTime() + 30_000).toISOString();
  await rows("insert into replies (workspace_id, contact_id, provider_id, body, label, received_at) values ($1, $2, 'newer', 'And in blue?', 'question', $3)", [scene.workspace, contact, newer]);
  await approve(answer.id as string, scene.user);
  await makeDue(answer.id as string);
  expect(await sendNext(scene.workspace, { ...scene.options, ...later })).toEqual({ outcome: "sent", messageId: answer.id });
  expect(scene.box.sent[1]).toMatchObject({ to: testInbox, threadId, thread: { inReplyTo: `<${reply.provider_id}@fake.example>` } });
  expect(scene.box.sent[1].mime).not.toContain("List-Unsubscribe");
  expect(scene.box.sent[1].text).toContain("https://void-hub.example/stop/");
  expect((await repliesOf(contact)).map(({ handled_at }) => handled_at !== null)).toEqual([true, false]);
});

test("without AI a reply is saved without a label and stops the follow-ups, a clear stop still blocks, and sorting happens later", async () => {
  const scene = await newScene({ send_mode: "live" });
  const asking = await contacted(scene);
  const stopping = await contacted(scene);
  await prepareFollowUps(scene.workspace, scene.options);
  scene.box.receive({ from: asking.email, threadId: asking.threadId, text: "What is the price for 150?", receivedAt: workingTime });
  scene.box.receive({ from: stopping.email, threadId: stopping.threadId, text: "Unsubscribe", receivedAt: workingTime });
  const options = { ...scene.options, ...later };
  expect(await readInbox(scene.workspace, { ...options, ai: noAi })).toMatchObject({ saved: 2, unsorted: 1, answersDrafted: 0 });
  expect((await repliesOf(asking.contact))[0].label).toBeNull();
  const waiting = await rows("select 1 from messages where workspace_id = $1 and status = 'draft'", [scene.workspace]);
  expect(waiting).toEqual([]);
  expect(await blocked(scene.workspace)).toEqual([{ email: stopping.email, reason: "asked to stop" }]);

  expect(await readInbox(scene.workspace, options)).toMatchObject({ saved: 0, sortedLater: 1, answersDrafted: 1 });
  expect((await repliesOf(asking.contact))[0].label).toBe("question");
});

test("a colleague who says stop in the same thread is blocked together with the contact", async () => {
  const scene = await newScene({ send_mode: "live" });
  const { email, threadId } = await contacted(scene);
  scene.box.receive({ from: "colleague@shop.example", threadId, text: "Remove us from your list.", receivedAt: workingTime });
  await readInbox(scene.workspace, { ...scene.options, ...later });
  expect((await blocked(scene.workspace)).map((row) => row.email).sort()).toEqual([email, "colleague@shop.example"].sort());
});

const report = (email: string, code: string, action = "failed") =>
  `Reporting-MTA: dns; googlemail.com\n\nFinal-Recipient: rfc822; ${email}\nAction: ${action}\nStatus: ${code}\n`;
const fromServer = { from: "mailer-daemon@googlemail.com", isReport: true, text: "Address not found", receivedAt: workingTime };

test("a returned email blocks the address once, leaves the sent message alone and is not a reply", async () => {
  const scene = await newScene({ send_mode: "live" });
  const { contact, email, id, threadId } = await contacted(scene);
  await prepareFollowUps(scene.workspace, scene.options);
  scene.box.receive({ ...fromServer, threadId, deliveryStatus: report(email, "5.1.1") });
  const options = { ...scene.options, ...later };
  expect(await readInbox(scene.workspace, options)).toMatchObject({ bounced: 1, saved: 0, failed: 0 });
  expect(await readInbox(scene.workspace, options)).toMatchObject({ bounced: 0, saved: 0, failed: 0 });
  expect(await blocked(scene.workspace)).toEqual([{ email, reason: "bounced" }]);
  expect((await message(id)).status).toBe("sent");
  expect((await repliesOf(contact))[0]).toMatchObject({ label: "auto_reply" });
  expect((await one("select count(*)::int as n from messages where contact_id = $1 and status = 'cancelled'", [contact])).n).toBe(2);
});

test("a temporary problem, a forged report or a report about the test inbox blocks nobody", async () => {
  const scene = await newScene({ send_mode: "live" });
  const { email, company: companyId, threadId } = await contacted(scene);
  const reports = [
    { threadId, deliveryStatus: report(email, "4.4.1", "delayed") },
    { threadId, deliveryStatus: report(email, "5.2.2") },
    { threadId, deliveryStatus: report(testInbox, "5.1.1") },
    { threadId, deliveryStatus: null, text: `Status: 5.1.1 Final-Recipient: rfc822; ${email}` },
    { deliveryStatus: report(email, "5.1.1") },
  ];
  for (const extra of reports) scene.box.receive({ ...fromServer, ...extra });
  scene.box.receive({ from: email, threadId, text: `Is this right?\n${report(email, "5.1.1")}`, receivedAt: workingTime });
  expect(await readInbox(scene.workspace, { ...scene.options, ...later })).toMatchObject({ bounced: 0, ignored: 1, saved: 1, failed: 0 });
  expect(await blocked(scene.workspace)).toEqual([]);
  expect((await company(companyId)).status).toBe("replied");
});
