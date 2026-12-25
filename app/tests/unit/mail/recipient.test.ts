import { afterEach, expect, test, vi } from "vitest";
import { deliver } from "@/lib/mail/deliver";
import { createFakeMailbox } from "@/lib/mail/fake";
import { getMailbox } from "@/lib/mail/mailbox";
import { chooseRecipient } from "@/lib/mail/recipient";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

const buyer = "jane@shop.example";
const testInbox = "owner@inbox.example";

test("test mode always uses the test inbox, live mode uses the buyer", () => {
  expect(chooseRecipient({ mode: "test", buyer, testInbox })).toEqual({ ok: true, to: testInbox });
  expect(chooseRecipient({ mode: "test", buyer: null, testInbox })).toEqual({ ok: true, to: testInbox });
  expect(chooseRecipient({ mode: "live", buyer, testInbox })).toEqual({ ok: true, to: buyer });
  expect(chooseRecipient({ mode: "live", buyer, testInbox: undefined })).toEqual({ ok: true, to: buyer });
});

test.each(["off", "", "LIVE", "Test", undefined, null, 1, true])("mode %s is refused", (mode) => {
  expect(chooseRecipient({ mode, buyer, testInbox }).ok).toBe(false);
});

test.each([undefined, "", "  ", "owner", "a@b.example, jane@shop.example", "a@b.example\nBcc: jane@shop.example", "<a@b.example>", buyer, "JANE@shop.example"])(
  "test inbox %j is refused",
  (value) => expect(chooseRecipient({ mode: "test", buyer, testInbox: value }).ok).toBe(false),
);

test.each([null, "", "jane", "jane@shop.example,x@y.example", "jane@shop.example\r\nCc: x@y.example"])("live mode refuses the address %j", (value) => {
  expect(chooseRecipient({ mode: "live", buyer: value, testInbox }).ok).toBe(false);
});

test("a refused recipient never reaches the mailbox", async () => {
  vi.stubEnv("TEST_INBOX", "");
  const box = createFakeMailbox();
  const email = { fromName: "Sam", subject: "Hi", text: "Hello", thread: null, unsubscribeUrl: null, buyer };
  for (const mode of ["test", "off", "other"]) await expect(deliver(box.transport, { ...email, mode })).rejects.toThrow();
  expect(box.attempts).toBe(0);
});

test("the fake mailbox needs USE_FAKES=true, is refused on the live website, and is never a silent replacement", () => {
  for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"]) vi.stubEnv(name, "");
  vi.stubEnv("USE_FAKES", "");
  expect(() => getMailbox()).toThrow("GOOGLE_CLIENT_ID");
  vi.stubEnv("USE_FAKES", "true");
  expect(getMailbox()).toHaveProperty("sent");
  vi.stubEnv("VERCEL_ENV", "production");
  expect(() => getMailbox()).toThrow("USE_FAKES");
});
