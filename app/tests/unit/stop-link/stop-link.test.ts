// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { addFooter, createStopToken, readStopToken, unsubscribeHeaders, type StopTarget } from "@/lib/stop-link";

vi.mock("server-only", () => ({}));

const target: StopTarget = {
  kind: "message",
  id: "11111111-1111-4111-8111-111111111111",
  workspaceId: "22222222-2222-4222-8222-222222222222",
};

beforeEach(() => vi.stubEnv("STOP_LINK_SECRET", "a".repeat(32)));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

test("a link gives back the same ids, also many years later", () => {
  vi.useFakeTimers({ now: new Date("2026-01-01") });
  const tokens = [target, { ...target, kind: "contact" } as const].map(createStopToken);
  vi.setSystemTime(new Date("2046-01-01"));
  expect(tokens.map(readStopToken)).toEqual([target, { ...target, kind: "contact" }]);
  expect(tokens[0]).toMatch(/^[A-Za-z0-9._-]+$/);
});

test("changing any single character is refused", () => {
  const token = createStopToken(target);
  for (let i = 0; i < token.length; i++) {
    for (const other of ["0", "1", "A", "B", "c", "m", "-", "."]) {
      if (token[i] !== other) expect(readStopToken(token.slice(0, i) + other + token.slice(i + 1))).toBeNull();
    }
  }
});

test("other changes and rubbish are refused", () => {
  const token = createStopToken(target);
  const other = createStopToken({ ...target, id: "33333333-3333-4333-8333-333333333333" });
  const swapped = [...other.split(".").slice(0, 4), token.split(".")[4]].join(".");
  for (const bad of [swapped, token.toUpperCase(), `${token}=`, `${token}\n`, ` ${token}`, token.slice(0, -1), "", null, undefined, [token], {}]) {
    expect(readStopToken(bad)).toBeNull();
  }
});

test("a link made with another secret is refused", () => {
  const token = createStopToken(target);
  vi.stubEnv("STOP_LINK_SECRET", "b".repeat(32));
  expect(readStopToken(token)).toBeNull();
});

test.each(["", " ".repeat(40), "a".repeat(31)])("a missing or short secret stops everything", (secret) => {
  const token = createStopToken(target);
  vi.stubEnv("STOP_LINK_SECRET", secret);
  expect(() => createStopToken(target)).toThrow("STOP_LINK_SECRET");
  expect(() => readStopToken(token)).toThrow("STOP_LINK_SECRET");
  expect(() => readStopToken("rubbish")).toThrow("STOP_LINK_SECRET");
});

test("an email address cannot be put in a link", () => {
  expect(() => createStopToken({ ...target, id: "jane@north.example" })).toThrow();
  expect(() => createStopToken({ ...target, workspaceId: "" })).toThrow();
});

test("gives the two one-click headers and refuses unsafe links", () => {
  expect(unsubscribeHeaders("https://hub.example/api/stop/abc")).toEqual({
    "List-Unsubscribe": "<https://hub.example/api/stop/abc>",
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  });
  for (const bad of ["", "http://hub.example/a", "https://hub.example/a>\r\nBcc: x@y.example", "mailto:a@b.example"]) {
    expect(() => unsubscribeHeaders(bad)).toThrow();
  }
});

const footer = { senderName: "Sam Seller", postalAddress: "1 Test Road\nTest Town", stopLink: "https://hub.example/stop/abc" };

test("adds the sender name, postal address and stop link", () => {
  expect(addFooter("Hello Ann,\n\nA question?\n", footer)).toBe(
    "Hello Ann,\n\nA question?\n\nSam Seller\n1 Test Road\nTest Town\n\nIf you do not want emails from us, open this link and press the button:\nhttps://hub.example/stop/abc\n",
  );
});

test("refuses an email when any part is missing", () => {
  for (const part of ["senderName", "postalAddress", "stopLink"] as const) {
    expect(() => addFooter("Hello", { ...footer, [part]: " " })).toThrow("cannot be sent");
  }
  expect(() => addFooter("", footer)).toThrow("message text");
  expect(() => addFooter("Hello", { ...footer, postalAddress: "[YOUR ADDRESS]" })).toThrow("placeholder");
  expect(() => addFooter("Hello", { ...footer, stopLink: "/stop/abc" })).toThrow("web address");
});
