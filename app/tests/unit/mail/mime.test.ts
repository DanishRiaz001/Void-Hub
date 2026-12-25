import { expect, test } from "vitest";
import { buildMime } from "@/lib/mail/mime";

const email = {
  to: "jane@shop.example", fromAddress: "sales@hub.example", fromName: "Sam Seller", subject: "Hoodies for you",
  text: "Hello Jane,\n\nZażółć 👕\n", thread: null, unsubscribeUrl: null,
};
const split = (mime: string) => {
  const at = mime.indexOf("\r\n\r\n");
  return { head: mime.slice(0, at), body: Buffer.from(mime.slice(at), "base64").toString("utf8") };
};
const decodeWords = (value: string) =>
  value.replace(/\r\n /g, " ").replace(/\?=\s+=\?/g, "?==?").replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_, data) => Buffer.from(data, "base64").toString("utf8"));

test("a plain email has exactly the expected lines and keeps its words", () => {
  const { head, body } = split(buildMime(email));
  expect(head.split("\r\n")).toEqual([
    'From: "Sam Seller" <sales@hub.example>',
    "To: jane@shop.example",
    "Subject: Hoodies for you",
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
  ]);
  expect(body).toBe("Hello Jane,\r\n\r\nZażółć 👕\r\n");
});

test("subjects and names in any language survive, in short lines", () => {
  const subject = "Größe 👕 ".repeat(20).trim();
  const { head } = split(buildMime({ ...email, subject, fromName: 'Zoë "The Boss" <x>' }));
  expect(head).toMatch(/^[\x00-\x7f]*$/);
  for (const line of head.split("\r\n")) expect(line.length).toBeLessThanOrEqual(100);
  const plain = decodeWords(head);
  expect(plain).toContain(`Subject: ${subject}`);
  expect(plain).toContain('From: Zoë "The Boss" <x> <sales@hub.example>');
  expect(head).toContain("<sales@hub.example>");
});

test("a subject that looks encoded is shown as written", () => {
  const { head } = split(buildMime({ ...email, subject: "=?UTF-8?B?SGFjaw==?=" }));
  expect(decodeWords(head)).toContain("Subject: =?UTF-8?B?SGFjaw==?=");
});

test.each([
  { subject: "Hi\r\nBcc: x@y.example" }, { subject: "Hi\nBcc: x@y.example" }, { subject: "Hi\0" }, { subject: "Hi\u2028x" }, { subject: " " },
  { fromName: "Sam\r\nBcc: x@y.example" }, { fromName: "" },
  { to: "jane@shop.example\r\nBcc: x@y.example" }, { to: "jane@shop.example, x@y.example" }, { to: "Jane <jane@shop.example>" },
  { fromAddress: "sales@hub.example\nX: y" },
  { thread: { threadId: "t", inReplyTo: "<a@b>\r\nBcc: x@y.example", references: [] } },
  { thread: { threadId: "t", inReplyTo: "<a@b>", references: ["<c@d> <e@f>"] } },
  { unsubscribeUrl: "https://hub.example/x\r\nBcc: x@y.example" }, { unsubscribeUrl: "http://hub.example/x" },
])("refuses %j", (change) => {
  expect(() => buildMime({ ...email, ...change })).toThrow();
});

test("text that looks like headers stays in the body", () => {
  const { head, body } = split(buildMime({ ...email, text: "\r\nBcc: x@y.example\r\n\r\nHello" }));
  expect(head).not.toContain("x@y.example");
  expect(body).toContain("Bcc: x@y.example");
});

test("follow-ups and the unsubscribe lines", () => {
  const { head } = split(buildMime({
    ...email, unsubscribeUrl: "https://hub.example/api/stop/abc",
    thread: { threadId: "t", inReplyTo: "<b@mail>", references: ["<a@mail>", "<b@mail>"] },
  }));
  expect(head).toContain("In-Reply-To: <b@mail>\r\nReferences: <a@mail>\r\n <b@mail>\r\n");
  expect(head).toContain("List-Unsubscribe: <https://hub.example/api/stop/abc>\r\nList-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n");
});
