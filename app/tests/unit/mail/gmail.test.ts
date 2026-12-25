import { expect, test } from "vitest";
import { createGmailMailbox, gmailScopes } from "@/lib/mail/gmail";
import { MailRefusedError, MailUncertainError } from "@/lib/mail/types";

type Call = { url: URL; method: string; headers: Headers; body: string };
type Answer = unknown | (() => Response | Promise<Response>);

function gmail(answers: Record<string, Answer>) {
  const calls: Call[] = [];
  let clock = 0;
  const all: Record<string, Answer> = {
    "POST /token": { access_token: "access", expires_in: 3600 },
    "GET /gmail/v1/users/me/profile": { emailAddress: "Sales@Hub.example" },
    ...answers,
  };
  const fakeFetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? "GET";
    calls.push({ url, method, headers: new Headers(init.headers), body: String(init.body ?? "") });
    const key = `${method} ${url.pathname}`;
    const answer = all[`${key}#${url.searchParams.get("format") ?? url.searchParams.get("pageToken") ?? ""}`] ?? all[key];
    if (answer === undefined) throw new Error(`unexpected call: ${key}`);
    return typeof answer === "function" ? answer() : Response.json(answer);
  };
  const mailbox = createGmailMailbox({
    clientId: "id", clientSecret: "secret", refreshToken: "refresh", fetch: fakeFetch as typeof fetch, now: () => clock,
  });
  return { ...mailbox, calls, wait: (ms: number) => (clock += ms) };
}

const send = "POST /gmail/v1/users/me/messages/send";
const email = { to: "jane@shop.example", fromName: "Sam", subject: "Hi", text: "Hello", thread: null, unsubscribeUrl: null };
const b64 = (text: string) => Buffer.from(text).toString("base64url");

test("asks only for sending and reading", () => {
  expect(gmailScopes).toEqual(["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.readonly"]);
});

test("signs in with the refresh token once, and again when the token is old", async () => {
  const box = gmail({});
  expect(await box.transport.check()).toEqual({ address: "sales@hub.example" });
  await box.transport.check();
  const signIns = () => box.calls.filter(({ url }) => url.href === "https://oauth2.googleapis.com/token");
  expect(signIns()).toHaveLength(1);
  expect(Object.fromEntries(new URLSearchParams(signIns()[0].body))).toEqual({
    client_id: "id", client_secret: "secret", refresh_token: "refresh", grant_type: "refresh_token",
  });
  box.wait(3500 * 1000);
  await box.transport.check();
  expect(signIns()).toHaveLength(2);
});

test("sends the finished email from our own address", async () => {
  const box = gmail({ [send]: { id: "m1", threadId: "t1" } });
  expect(await box.transport.send(email)).toEqual({ messageId: "m1", threadId: "t1" });
  const call = box.calls.at(-1)!;
  expect(call.url.href).toBe("https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
  expect(call.headers.get("authorization")).toBe("Bearer access");
  const { raw, ...rest } = JSON.parse(call.body);
  expect(rest).toEqual({});
  expect(Buffer.from(raw, "base64url").toString()).toMatch(/^From: "Sam" <sales@hub\.example>\r\nTo: jane@shop\.example\r\nSubject: Hi\r\n/);
});

test("a follow-up uses the real message id and thread of the earlier email", async () => {
  const box = gmail({
    "GET /gmail/v1/users/me/messages/m1": {
      id: "m1", threadId: "t1", payload: { headers: [{ name: "Message-Id", value: "<b@mail.gmail.com>" }, { name: "References", value: "<a@mail.gmail.com>" }] },
    },
    [send]: { id: "m2", threadId: "t1" },
  });
  const thread = await box.transport.prepare("m1");
  expect(thread).toEqual({ threadId: "t1", inReplyTo: "<b@mail.gmail.com>", references: ["<a@mail.gmail.com>"] });
  await box.transport.send({ ...email, thread });
  const { raw, threadId } = JSON.parse(box.calls.at(-1)!.body);
  expect(threadId).toBe("t1");
  expect(Buffer.from(raw, "base64url").toString()).toContain("In-Reply-To: <b@mail.gmail.com>\r\nReferences: <a@mail.gmail.com>\r\n <b@mail.gmail.com>");
});

test("an earlier email that is gone is a clear refusal", async () => {
  const box = gmail({ "GET /gmail/v1/users/me/messages/m1": () => new Response("", { status: 404 }) });
  await expect(box.transport.prepare("m1")).rejects.toThrow(MailRefusedError);
});

test.each([400, 401, 403, 404, 413, 429])("status %i means it was certainly not sent", async (status) => {
  const box = gmail({ [send]: () => new Response("jane@shop.example", { status }) });
  const error = await box.transport.send(email).catch((caught) => caught);
  expect(error).toBeInstanceOf(MailRefusedError);
  expect(error.message).not.toContain("jane");
  expect(box.calls.filter(({ url }) => url.pathname.endsWith("/send"))).toHaveLength(1);
});

test.each<[string, () => Response | Promise<Response>]>([
  ["500", () => new Response("", { status: 500 })],
  ["503", () => new Response("", { status: 503 })],
  ["408", () => new Response("", { status: 408 })],
  ["a lost connection", () => Promise.reject(new TypeError("fetch failed"))],
  ["a timeout", () => Promise.reject(new DOMException("too slow", "TimeoutError"))],
  ["an answer that is not JSON", () => new Response("ok")],
  ["an answer without an id", () => Response.json({})],
])("%s while sending means nobody knows, and it is tried once", async (_, answer) => {
  const box = gmail({ [send]: answer });
  await expect(box.transport.send(email)).rejects.toThrow(MailUncertainError);
  expect(box.calls.filter(({ url }) => url.pathname.endsWith("/send"))).toHaveLength(1);
});

test("a failed sign-in is a clear refusal and nothing is sent", async () => {
  for (const answer of [() => Response.json({ error: "invalid_grant" }, { status: 400 }), () => Promise.reject(new TypeError("x"))]) {
    const box = gmail({ "POST /token": answer });
    await expect(box.transport.send(email)).rejects.toThrow(MailRefusedError);
    expect(box.calls.some(({ url }) => url.pathname.endsWith("/send"))).toBe(false);
  }
});

test("lists every page, oldest first, with an exact start time", async () => {
  const path = "GET /gmail/v1/users/me/messages";
  const box = gmail({
    [path]: { messages: [{ id: "3", threadId: "c" }, { id: "2", threadId: "b" }], nextPageToken: "next" },
    [`${path}#next`]: { messages: [{ id: "1", threadId: "a" }] },
  });
  const found = await box.inbox.list(new Date(1_700_000_000_500));
  expect(found.map(({ id }) => id)).toEqual(["1", "2", "3"]);
  const query = box.calls.at(-1)!.url.searchParams;
  expect(query.get("q")).toContain("after:1700000000 ");
  expect(query.get("includeSpamTrash")).toBe("true");
});

const received = (payload: object, extra: object = {}) => ({ id: "r1", threadId: "t1", internalDate: "1700000000000", labelIds: ["INBOX"], payload, ...extra });
const headers = (more: Record<string, string> = {}) =>
  Object.entries({ From: '"Jane <x@y.example>" <Jane@Shop.example>', Subject: "Re: Hi", ...more }).map(([name, value]) => ({ name, value }));
const message = "GET /gmail/v1/users/me/messages/r1";

test("reads the plain text and skips attachments", async () => {
  const box = gmail({
    [message]: received({
      mimeType: "multipart/mixed", headers: headers(),
      parts: [
        { mimeType: "text/plain", filename: "notes.txt", body: { data: b64("attached") } },
        { mimeType: "multipart/alternative", parts: [{ mimeType: "text/plain", body: { data: b64("Größe?") } }, { mimeType: "text/html", body: { data: b64("<b>no</b>") } }] },
      ],
    }),
  });
  expect(await box.inbox.read("r1")).toEqual({
    id: "r1", threadId: "t1", from: "jane@shop.example", subject: "Re: Hi", text: "Größe?", receivedAt: new Date(1_700_000_000_000),
    isOurs: false, isAutomatic: false, isReport: false, deliveryStatus: null,
  });
});

test("reads HTML-only mail, old character sets, automatic replies and our own mail", async () => {
  const html = gmail({ [message]: received({ mimeType: "text/html", headers: headers({ "Auto-Submitted": "auto-replied" }), body: { data: b64("<style>x</style><p>Away</p>") } }) });
  expect(await html.inbox.read("r1")).toMatchObject({ text: "Away", isAutomatic: true });
  const old = gmail({
    [message]: received({ mimeType: "text/plain", headers: headers({ "Content-Type": "text/plain; charset=iso-8859-1", "Auto-Submitted": "no" }), body: { data: Buffer.from("Größe", "latin1").toString("base64url") } }),
  });
  expect(await old.inbox.read("r1")).toMatchObject({ text: "Größe", isAutomatic: false });
  const sent = gmail({ [message]: received({ mimeType: "text/plain", headers: headers() }, { labelIds: ["SENT"] }) });
  expect((await sent.inbox.read("r1"))?.isOurs).toBe(true);
  const own = gmail({ [message]: received({ mimeType: "text/plain", headers: headers({ From: "sales@hub.example" }) }) });
  expect((await own.inbox.read("r1"))?.isOurs).toBe(true);
});

test("takes the delivery status only from a real report", async () => {
  const status = "Reporting-MTA: dns; x\r\n\r\nFinal-Recipient: rfc822; jane@shop.example\r\nAction: failed\r\nStatus: 5.1.1";
  const raw = b64(`Content-Type: multipart/report; boundary="b"\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nSorry\r\n--b\r\nContent-Type: message/delivery-status\r\n\r\n${status}\r\n--b--\r\n`);
  const from = { From: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>" };
  const real = gmail({
    [`${message}#full`]: received({ mimeType: "multipart/report", headers: headers(from), parts: [{ mimeType: "text/plain", body: { data: b64("Sorry") } }, { mimeType: "message/delivery-status" }] }),
    [`${message}#raw`]: { raw },
  });
  expect(await real.inbox.read("r1")).toMatchObject({ isReport: true, text: "Sorry", deliveryStatus: status.replaceAll("\r\n", "\n") });
  const forged = gmail({ [message]: received({ mimeType: "text/plain", headers: headers(), body: { data: raw } }) });
  expect(await forged.inbox.read("r1")).toMatchObject({ isReport: false, deliveryStatus: null });
});
